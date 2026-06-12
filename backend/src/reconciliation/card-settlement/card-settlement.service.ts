import { Injectable } from '@nestjs/common';
import {
  PaymentEventStatus,
  PaymentEventKind,
  TransactionStatus as PrismaTransactionStatus,
  TransactionProcessingKind,
  TransactionSourceType,
  UploadType,
} from '@prisma/client';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  getBankTransactionDirection,
  processingKindForAction,
  resolveBankCardUploadAction,
} from './bank-card-upload-routing';
import { resolvePayableSubAccountTitleForCard } from './card-payable-sub.util';

@Injectable()
export class CardSettlementService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * BANK_CSV 파싱 직후: linkedBankAccountId 일치 시에만 CHECK 중복 제외 / CREDIT 대금 후보.
   */
  async classifyBankTransactionsForUpload(
    corporationId: string,
    uploadedFileId: string,
  ): Promise<{ updated: number }> {
    const uploadedFile = await this.prisma.uploadedFile.findFirst({
      where: { id: uploadedFileId, corporationId },
      select: {
        uploadType: true,
        corporationBankAccountId: true,
      },
    });

    if (!uploadedFile || uploadedFile.uploadType !== UploadType.BANK_CSV) {
      return { updated: 0 };
    }

    const registeredCards = await this.prisma.corporationPaymentCard.findMany({
      where: { corporationId, isActive: true },
      select: {
        id: true,
        cardType: true,
        issuerKey: true,
        issuerName: true,
        cardNumberLast4: true,
        payableSubAccountTitle: true,
        linkedBankAccountId: true,
        isActive: true,
      },
    });

    const rows = await this.prisma.transactionRaw.findMany({
      where: {
        corporationId,
        sourceFileId: uploadedFileId,
        sourceType: TransactionSourceType.BANK_CSV,
        status: PrismaTransactionStatus.RAW,
      },
      select: {
        id: true,
        merchantName: true,
        amount: true,
        transactionDate: true,
        rawPayload: true,
      },
    });

    let updated = 0;
    for (const row of rows) {
      const direction = getBankTransactionDirection(row.rawPayload);
      const action = resolveBankCardUploadAction({
        sourceType: TransactionSourceType.BANK_CSV,
        direction,
        merchantName: row.merchantName ?? '',
        amount: Number(row.amount),
        uploadBankAccountId: uploadedFile.corporationBankAccountId,
        registeredCards,
        rawPayload: row.rawPayload,
      });

      const processingKind = processingKindForAction(action);
      if (processingKind === TransactionProcessingKind.EXPENSE_OCCURRENCE) {
        continue;
      }

      await this.prisma.transactionRaw.update({
        where: { id: row.id },
        data: { processingKind },
      });
      updated += 1;

      if (action.kind === 'BANK_SETTLEMENT_CANDIDATE') {
        await this.ensurePaymentEventForSettlement(
          corporationId,
          row.id,
          row.transactionDate,
          action,
        );
      }
    }

    return { updated };
  }

  private async ensurePaymentEventForSettlement(
    corporationId: string,
    bankTransactionId: string,
    paymentDate: Date,
    action: {
      settlementAmount: number;
      issuerKey: string;
      matchedCardId: string;
    },
  ): Promise<void> {
    const existing = await this.prisma.paymentEvent.findFirst({
      where: { bankTransactionId },
    });
    if (existing) return;

    const card = await this.prisma.corporationPaymentCard.findFirst({
      where: {
        id: action.matchedCardId,
        corporationId,
        isActive: true,
      },
      select: {
        payableSubAccountTitle: true,
        issuerName: true,
      },
    });

    const subAccountTitle = card
      ? resolvePayableSubAccountTitleForCard(card)
      : null;

    await this.prisma.paymentEvent.create({
      data: {
        corporationId,
        kind: PaymentEventKind.CARD_SETTLEMENT,
        bankTransactionId,
        paymentDate,
        amount: new Prisma.Decimal(action.settlementAmount),
        cardIssuerKey: action.issuerKey,
        paymentCardId: action.matchedCardId,
        subAccountTitle,
        status: PaymentEventStatus.CANDIDATE,
      },
    });
  }
}
