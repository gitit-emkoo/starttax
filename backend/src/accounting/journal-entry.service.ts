import { Injectable } from '@nestjs/common';
import {
  JournalEntry,
  JournalEntryStatus,
  Prisma,
  TransactionProcessingKind,
  TransactionRaw,
} from '@prisma/client';
import { assertOccurrenceJournalAllowed, assertApOccurrenceVendorLinked } from '../reconciliation/card-settlement/settlement-expense.guard';
import { applyVendorPayableSubToPlan } from '../reconciliation/ap-occurrence/vendor-payable-sub.util';
import { applyVendorReceivableSubToPlan } from '../reconciliation/ar-occurrence/vendor-receivable-sub.util';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { buildJournalEntryPlan } from './journal/journal-entry.builder';
import {
  applyCardPayableSubToPlan,
  resolveCardPayableSubForOccurrence,
} from '../reconciliation/card-settlement/card-payable-sub.util';
import {
  JournalValidationError,
  JournalValidationCodeType,
} from './journal/journal-validation.codes';

type PrismaTx = Prisma.TransactionClient;

/**
 * 전표 생성은 이 서비스 내부에서만 수행한다.
 * Controller·StateMachine은 createForTransaction()만 호출한다.
 */
@Injectable()
export class JournalEntryService {
  /**
   * ACCOUNTING_PROCESSING 상태에서 호출.
   * 멱등: 이미 CONFIRMED 전표가 있으면 재생성하지 않고 반환.
   */
  async createForTransaction(
    tx: PrismaTx,
    transaction: TransactionRaw,
  ): Promise<JournalEntry> {
    assertOccurrenceJournalAllowed(
      transaction.processingKind,
      transaction.id,
    );
    assertApOccurrenceVendorLinked(
      transaction.processingKind,
      transaction.vendorId,
      transaction.id,
    );

    const existing = await tx.journalEntry.findUnique({
      where: { transactionId: transaction.id },
      include: { lines: true },
    });

    if (existing?.status === JournalEntryStatus.CONFIRMED) {
      return existing;
    }

    if (existing) {
      await this.deleteDraftEntry(tx, existing.id);
    }

    let plan;
    try {
      plan = buildJournalEntryPlan(transaction);
      const cardPayableSub = await resolveCardPayableSubForOccurrence(
        tx,
        transaction,
      );
      if (cardPayableSub) {
        plan = applyCardPayableSubToPlan(plan, cardPayableSub);
      }
      if (
        transaction.processingKind === TransactionProcessingKind.AP_OCCURRENCE ||
        transaction.processingKind === TransactionProcessingKind.AR_OCCURRENCE
      ) {
        const vendor = await tx.vendor.findFirst({
          where: {
            id: transaction.vendorId!,
            corporationId: transaction.corporationId,
          },
          select: { tradeName: true },
        });
        if (!vendor?.tradeName?.trim()) {
          throw new AppException(
            ErrorCodes.VENDOR_NOT_LINKED,
            '연결된 거래처 정보를 찾을 수 없습니다.',
            HttpStatus.UNPROCESSABLE_ENTITY,
            { transactionId: transaction.id },
          );
        }
        const sub = vendor.tradeName.trim();
        plan =
          transaction.processingKind === TransactionProcessingKind.AR_OCCURRENCE
            ? applyVendorReceivableSubToPlan(plan, sub)
            : applyVendorPayableSubToPlan(plan, sub);
      }
    } catch (error) {
      throw this.toValidationException(error, transaction.id);
    }

    const entry = await tx.journalEntry.create({
      data: {
        corporationId: transaction.corporationId,
        transactionId: transaction.id,
        entryDate: transaction.transactionDate,
        accountTitle: transaction.accountTitle!,
        vatStatus: transaction.vatStatus!,
        status: JournalEntryStatus.DRAFT,
        lines: {
          create: plan.lines.map((line) => ({
            lineOrder: line.lineOrder,
            accountTitle: line.accountTitle,
            subAccountTitle: line.subAccountTitle,
            side: line.side,
            amount: line.amount,
          })),
        },
      },
      include: { lines: true },
    });

    return entry;
  }

  /**
   * ACCOUNTING_CONFIRMED 전이 직후 전표 확정.
   */
  async markConfirmed(tx: PrismaTx, transactionId: string): Promise<JournalEntry> {
    const entry = await tx.journalEntry.findUnique({
      where: { transactionId },
    });

    if (!entry) {
      throw new AppException(
        ErrorCodes.JOURNAL_CREATION_FAILED,
        '전표가 존재하지 않습니다.',
        HttpStatus.CONFLICT,
        { transactionId },
      );
    }

    return tx.journalEntry.update({
      where: { id: entry.id },
      data: {
        status: JournalEntryStatus.CONFIRMED,
        confirmedAt: new Date(),
      },
      include: { lines: true },
    });
  }

  /** 검증 실패·롤백 시 DRAFT 전표 제거 */
  async deleteDraftForTransaction(
    tx: PrismaTx,
    transactionId: string,
  ): Promise<void> {
    const existing = await tx.journalEntry.findUnique({
      where: { transactionId },
    });
    if (!existing || existing.status === JournalEntryStatus.CONFIRMED) {
      return;
    }
    await this.deleteDraftEntry(tx, existing.id);
  }

  private async deleteDraftEntry(tx: PrismaTx, journalEntryId: string): Promise<void> {
    await tx.journalEntryLine.deleteMany({ where: { journalEntryId } });
    await tx.journalEntry.delete({ where: { id: journalEntryId } });
  }

  private toValidationException(
    error: unknown,
    transactionId: string,
  ): AppException {
    if (error instanceof JournalValidationError) {
      return new AppException(
        ErrorCodes.JOURNAL_VALIDATION_FAILED,
        error.message,
        HttpStatus.UNPROCESSABLE_ENTITY,
        {
          transactionId,
          validationCode: error.code as JournalValidationCodeType,
        },
      );
    }
    if (error instanceof AppException) {
      return error;
    }
    return new AppException(
      ErrorCodes.JOURNAL_CREATION_FAILED,
      error instanceof Error ? error.message : '전표 생성에 실패했습니다.',
      HttpStatus.UNPROCESSABLE_ENTITY,
      { transactionId },
    );
  }
}
