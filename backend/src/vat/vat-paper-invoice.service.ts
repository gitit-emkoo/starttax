import { HttpStatus, Injectable } from '@nestjs/common';
import {
  Prisma,
  StateEntityType,
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
  VendorSource,
  VatFiling,
  VatFilingStatus,
  VatStatus,
} from '@prisma/client';
import { ClassificationService } from '../accounting/classification/classification.service';
import { JournalEntryService } from '../accounting/journal-entry.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { PrismaService } from '../common/prisma/prisma.service';
import { StateMachineService } from '../common/state-machine/state-machine.service';
import { normalizeBusinessNumber } from '../reconciliation/ap-occurrence/business-number.util';
import { assertExpenseOccurrenceProcessingKind } from '../reconciliation/card-settlement/settlement-expense.guard';
import { parseDateOnly } from './vat-filing-period.util';

type PrismaTx = Prisma.TransactionClient;

const PURCHASE_ACCOUNT_TITLE = '소모품비';
const PURCHASE_SUB_ACCOUNT_TITLE = '사무소모품';
const SALES_ACCOUNT_TITLE = '서비스매출';
const SALES_SUB_ACCOUNT_TITLE = '플랫폼매출';

export type VatPaperInvoiceDirection = 'PURCHASE' | 'SALES';

export type AddVatPaperInvoiceInput = {
  direction: VatPaperInvoiceDirection;
  transactionDate: string;
  merchantName: string;
  businessNumber: string;
  supplyAmount: number;
  vatAmount: number;
};

@Injectable()
export class VatPaperInvoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: StateMachineService,
    private readonly classificationService: ClassificationService,
    private readonly journalEntryService: JournalEntryService,
  ) {}

  async addForFiling(
    corporationId: string,
    actorUserId: string,
    filing: VatFiling,
    input: AddVatPaperInvoiceInput,
  ): Promise<{ transactionId: string }> {
    this.assertFilingAllowsPaperAdd(filing);

    const transactionDate = parseDateOnly(input.transactionDate);
    const periodStart = parseDateOnly(
      filing.periodStart.toISOString().slice(0, 10),
    );
    const periodEnd = parseDateOnly(
      filing.periodEnd.toISOString().slice(0, 10),
    );

    if (transactionDate < periodStart || transactionDate > periodEnd) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '작성일은 신고 대상 기간 안이어야 합니다.',
        HttpStatus.BAD_REQUEST,
        {
          transactionDate: input.transactionDate,
          periodStart: filing.periodStart.toISOString().slice(0, 10),
          periodEnd: filing.periodEnd.toISOString().slice(0, 10),
        },
      );
    }

    const merchantName = input.merchantName.trim();
    if (!merchantName) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '거래처명을 입력해 주세요.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const businessNumber = normalizeBusinessNumber(input.businessNumber);
    if (!businessNumber) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '사업자등록번호 10자리를 입력해 주세요.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const supplyAmount = Math.round(input.supplyAmount);
    const vatAmount = Math.round(input.vatAmount);
    if (supplyAmount <= 0) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '공급가액은 0보다 커야 합니다.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (vatAmount < 0) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '부가세는 0 이상이어야 합니다.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const isSales = input.direction === 'SALES';
    const processingKind = isSales
      ? TransactionProcessingKind.AR_OCCURRENCE
      : TransactionProcessingKind.AP_OCCURRENCE;
    const accountTitle = isSales ? SALES_ACCOUNT_TITLE : PURCHASE_ACCOUNT_TITLE;
    const subAccountTitle = isSales
      ? SALES_SUB_ACCOUNT_TITLE
      : PURCHASE_SUB_ACCOUNT_TITLE;

    const totalAmount = supplyAmount + vatAmount;

    const transactionId = await this.prisma.$transaction(async (tx) => {
      const vendor = await this.upsertVendor(tx, {
        corporationId,
        businessNumber,
        tradeName: merchantName,
      });

      const created = await tx.transactionRaw.create({
        data: {
          corporationId,
          transactionDate,
          merchantName,
          amount: totalAmount,
          vatAmount,
          sourceType: TransactionSourceType.PAPER_TAX_INVOICE,
          processingKind,
          vendorId: vendor.id,
          status: TransactionStatus.RAW,
          suggestedAccountTitle: accountTitle,
          suggestedSubAccountTitle: subAccountTitle,
          suggestedVatStatus: VatStatus.DEDUCTIBLE,
          rawPayload: isSales
            ? ({ __arClosingEligible: true } as Prisma.InputJsonValue)
            : undefined,
        },
      });

      await this.stateMachine.transition({
        entityType: StateEntityType.TRANSACTION_RAW,
        entityId: created.id,
        corporationId,
        toStatus: TransactionStatus.NEED_REVIEW,
        actorUserId,
        reason: 'vat-paper-invoice:classified',
        tx,
      });

      return created.id;
    });

    await this.classificationService.confirmClassification(
      transactionId,
      corporationId,
      actorUserId,
      {
        accountTitle,
        vatStatus: VatStatus.DEDUCTIBLE,
      },
    );

    await this.confirmAccounting(transactionId, corporationId, actorUserId);

    return { transactionId };
  }

  private async upsertVendor(
    tx: PrismaTx,
    params: {
      corporationId: string;
      businessNumber: string;
      tradeName: string;
    },
  ) {
    const tradeName = params.tradeName.trim() || '미확인 거래처';
    const now = new Date();

    const existing = await tx.vendor.findUnique({
      where: {
        corporationId_businessNumber: {
          corporationId: params.corporationId,
          businessNumber: params.businessNumber,
        },
      },
    });

    if (existing) {
      const aliases = new Set(existing.aliases);
      if (tradeName !== existing.tradeName) {
        aliases.add(tradeName);
      }
      return tx.vendor.update({
        where: { id: existing.id },
        data: {
          tradeName: existing.tradeName || tradeName,
          aliases: [...aliases],
          lastMatchedAt: now,
        },
      });
    }

    return tx.vendor.create({
      data: {
        corporationId: params.corporationId,
        businessNumber: params.businessNumber,
        tradeName,
        aliases: [],
        source: VendorSource.MANUAL_REVIEW,
        lastMatchedAt: now,
      },
    });
  }

  private async confirmAccounting(
    transactionId: string,
    corporationId: string,
    actorUserId: string,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const transaction = await tx.transactionRaw.findFirst({
        where: { id: transactionId, corporationId },
      });

      if (!transaction) {
        throw new AppException(
          ErrorCodes.NOT_FOUND,
          '거래를 찾을 수 없습니다.',
          HttpStatus.NOT_FOUND,
          { transactionId },
        );
      }

      assertExpenseOccurrenceProcessingKind(
        transaction.processingKind,
        transactionId,
      );

      if (transaction.status === TransactionStatus.ACCOUNTING_CONFIRMED) {
        return;
      }

      if (transaction.status !== TransactionStatus.USER_CONFIRMED) {
        throw new AppException(
          ErrorCodes.INVALID_STATE_TRANSITION,
          '회계 확정 가능한 상태의 거래가 아닙니다.',
          HttpStatus.CONFLICT,
          { transactionId, currentStatus: transaction.status },
        );
      }

      if (!transaction.accountTitle || !transaction.vatStatus) {
        throw new AppException(
          ErrorCodes.TRANSACTION_NOT_CONFIRMED,
          '분류 확정 후에만 회계 확정할 수 있습니다.',
          HttpStatus.CONFLICT,
          { transactionId },
        );
      }

      const processing = await this.stateMachine.transition({
        entityType: StateEntityType.TRANSACTION_RAW,
        entityId: transactionId,
        corporationId,
        toStatus: TransactionStatus.ACCOUNTING_PROCESSING,
        actorUserId,
        reason: 'vat-paper-invoice:confirm:start',
        tx,
      });

      try {
        await this.journalEntryService.createForTransaction(tx, processing.entity);

        await this.stateMachine.transition({
          entityType: StateEntityType.TRANSACTION_RAW,
          entityId: transactionId,
          corporationId,
          toStatus: TransactionStatus.ACCOUNTING_CONFIRMED,
          actorUserId,
          reason: 'vat-paper-invoice:confirm:success',
          tx,
        });

        await this.journalEntryService.markConfirmed(tx, transactionId);
      } catch (error) {
        await this.journalEntryService.deleteDraftForTransaction(tx, transactionId);
        await this.stateMachine.transition({
          entityType: StateEntityType.TRANSACTION_RAW,
          entityId: transactionId,
          corporationId,
          toStatus: TransactionStatus.NEED_REVIEW,
          actorUserId,
          reason: 'vat-paper-invoice:confirm:failed',
          tx,
        });
        if (error instanceof AppException) {
          throw error;
        }
        throw new AppException(
          ErrorCodes.JOURNAL_CREATION_FAILED,
          error instanceof Error
            ? error.message
            : '종이계산서 전표 생성에 실패했습니다.',
          HttpStatus.UNPROCESSABLE_ENTITY,
          { transactionId },
        );
      }
    });
  }

  private assertFilingAllowsPaperAdd(filing: VatFiling): void {
    if (filing.status === VatFilingStatus.FILED) {
      throw new AppException(
        ErrorCodes.VAT_ALREADY_FILED,
        '이미 신고 완료된 부가세 건에는 거래를 추가할 수 없습니다.',
        HttpStatus.CONFLICT,
        { filingId: filing.id },
      );
    }
    if (filing.status === VatFilingStatus.READY_TO_FILE) {
      throw new AppException(
        ErrorCodes.VALIDATION_ERROR,
        '신고값 확인 후에는 거래를 추가할 수 없습니다. 다시 집계가 필요하면 관리자에게 문의해 주세요.',
        HttpStatus.CONFLICT,
        { filingId: filing.id },
      );
    }
  }
}
