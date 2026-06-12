import { Injectable } from '@nestjs/common';
import {
  ApPaymentEvent,
  ApSettlementKind,
  ArCollectionEvent,
  ArSettlementKind,
  JournalEntry,
  JournalEntryKind,
  JournalEntryStatus,
  JournalLineSide,
  CorporationCardType,
  PaymentEvent,
  Prisma,
  VatStatus,
} from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { resolvePayableSubAccountTitleForCard } from '../reconciliation/card-settlement/card-payable-sub.util';

type PrismaTx = Prisma.TransactionClient;

const CARD_PAYABLE_ACCOUNT = '카드미지급금';
const CARD_PAYABLE_SUB = '법인카드';
const BANK_ACCOUNT = '보통예금';
const BANK_SUB = '법인통장';
const AP_PAYABLE_ACCOUNT = '미지급금';
const PREPAID_ACCOUNT = '선급금';
const AR_RECEIVABLE_ACCOUNT = '매출채권';
const ADVANCE_RECEIVED_ACCOUNT = '선수금';

@Injectable()
export class SettlementJournalService {
  /**
   * 카드대금 상계 전표 — PaymentEvent 1건당 2줄 (차변 카드미지급금 / 대변 보통예금).
   */
  async createCardSettlementJournal(
    tx: PrismaTx,
    paymentEvent: PaymentEvent,
  ): Promise<JournalEntry> {
    const existing = await tx.journalEntry.findUnique({
      where: { paymentEventId: paymentEvent.id },
      include: { lines: true },
    });

    if (existing?.status === JournalEntryStatus.CONFIRMED) {
      return existing;
    }

    if (existing) {
      await tx.journalEntryLine.deleteMany({
        where: { journalEntryId: existing.id },
      });
      await tx.journalEntry.delete({ where: { id: existing.id } });
    }

    const amount = this.toWholeWon(paymentEvent.amount);
    if (amount <= 0) {
      throw new AppException(
        ErrorCodes.JOURNAL_VALIDATION_FAILED,
        '카드값 납부 금액이 올바르지 않습니다.',
        HttpStatus.BAD_REQUEST,
        { paymentEventId: paymentEvent.id },
      );
    }

    const payableSub = await this.resolveCardPayableSubAccountTitle(
      tx,
      paymentEvent,
    );

    const entry = await tx.journalEntry.create({
      data: {
        corporationId: paymentEvent.corporationId,
        paymentEventId: paymentEvent.id,
        entryKind: JournalEntryKind.CARD_SETTLEMENT,
        entryDate: paymentEvent.paymentDate,
        accountTitle: CARD_PAYABLE_ACCOUNT,
        vatStatus: VatStatus.OUT_OF_SCOPE,
        status: JournalEntryStatus.CONFIRMED,
        confirmedAt: new Date(),
        lines: {
          create: [
            {
              lineOrder: 1,
              accountTitle: CARD_PAYABLE_ACCOUNT,
              subAccountTitle: payableSub,
              side: JournalLineSide.DEBIT,
              amount,
            },
            {
              lineOrder: 2,
              accountTitle: BANK_ACCOUNT,
              subAccountTitle: BANK_SUB,
              side: JournalLineSide.CREDIT,
              amount,
            },
          ],
        },
      },
      include: { lines: true },
    });

    return entry;
  }

  /**
   * 미지급금 지급 상계 — ApPaymentEvent 1건당 차변 미지급금 / 대변 보통예금.
   */
  async createApSettlementJournal(
    tx: PrismaTx,
    apPaymentEvent: ApPaymentEvent,
  ): Promise<JournalEntry> {
    const existing = await tx.journalEntry.findUnique({
      where: { apPaymentEventId: apPaymentEvent.id },
      include: { lines: true },
    });

    if (existing?.status === JournalEntryStatus.CONFIRMED) {
      return existing;
    }

    if (existing) {
      await tx.journalEntryLine.deleteMany({
        where: { journalEntryId: existing.id },
      });
      await tx.journalEntry.delete({ where: { id: existing.id } });
    }

    const amount = this.toWholeWon(apPaymentEvent.amount);
    if (amount <= 0) {
      throw new AppException(
        ErrorCodes.JOURNAL_VALIDATION_FAILED,
        '미지급금 지급 금액이 올바르지 않습니다.',
        HttpStatus.BAD_REQUEST,
        { apPaymentEventId: apPaymentEvent.id },
      );
    }

    const sub =
      apPaymentEvent.subAccountTitle?.trim() || '일반미지급';

    const debitAccount =
      apPaymentEvent.settlementKind === ApSettlementKind.PREPAID
        ? PREPAID_ACCOUNT
        : apPaymentEvent.debitAccountTitle?.trim() || AP_PAYABLE_ACCOUNT;

    const entry = await tx.journalEntry.create({
      data: {
        corporationId: apPaymentEvent.corporationId,
        apPaymentEventId: apPaymentEvent.id,
        entryKind: JournalEntryKind.AP_SETTLEMENT,
        entryDate: apPaymentEvent.paymentDate,
        accountTitle: debitAccount,
        vatStatus: VatStatus.OUT_OF_SCOPE,
        status: JournalEntryStatus.CONFIRMED,
        confirmedAt: new Date(),
        lines: {
          create: [
            {
              lineOrder: 1,
              accountTitle: debitAccount,
              subAccountTitle: sub,
              side: JournalLineSide.DEBIT,
              amount,
            },
            {
              lineOrder: 2,
              accountTitle: BANK_ACCOUNT,
              subAccountTitle: BANK_SUB,
              side: JournalLineSide.CREDIT,
              amount,
            },
          ],
        },
      },
      include: { lines: true },
    });

    return entry;
  }

  /**
   * 매출채권 수금 상계 — ArCollectionEvent 1건당 차변 보통예금 / 대변 매출채권·선수금.
   */
  async createArSettlementJournal(
    tx: PrismaTx,
    arCollectionEvent: ArCollectionEvent,
  ): Promise<JournalEntry> {
    const existing = await tx.journalEntry.findUnique({
      where: { arCollectionEventId: arCollectionEvent.id },
      include: { lines: true },
    });

    if (existing?.status === JournalEntryStatus.CONFIRMED) {
      return existing;
    }

    if (existing) {
      await tx.journalEntryLine.deleteMany({
        where: { journalEntryId: existing.id },
      });
      await tx.journalEntry.delete({ where: { id: existing.id } });
    }

    const amount = this.toWholeWon(arCollectionEvent.amount);
    if (amount <= 0) {
      throw new AppException(
        ErrorCodes.JOURNAL_VALIDATION_FAILED,
        '입금 금액이 올바르지 않습니다.',
        HttpStatus.BAD_REQUEST,
        { arCollectionEventId: arCollectionEvent.id },
      );
    }

    const sub =
      arCollectionEvent.subAccountTitle?.trim() || '일반매출채권';

    const creditAccount =
      arCollectionEvent.settlementKind === ArSettlementKind.ADVANCE_RECEIVED
        ? ADVANCE_RECEIVED_ACCOUNT
        : AR_RECEIVABLE_ACCOUNT;

    const entry = await tx.journalEntry.create({
      data: {
        corporationId: arCollectionEvent.corporationId,
        arCollectionEventId: arCollectionEvent.id,
        entryKind: JournalEntryKind.AR_SETTLEMENT,
        entryDate: arCollectionEvent.paymentDate,
        accountTitle: creditAccount,
        vatStatus: VatStatus.OUT_OF_SCOPE,
        status: JournalEntryStatus.CONFIRMED,
        confirmedAt: new Date(),
        lines: {
          create: [
            {
              lineOrder: 1,
              accountTitle: BANK_ACCOUNT,
              subAccountTitle: BANK_SUB,
              side: JournalLineSide.DEBIT,
              amount,
            },
            {
              lineOrder: 2,
              accountTitle: creditAccount,
              subAccountTitle: sub,
              side: JournalLineSide.CREDIT,
              amount,
            },
          ],
        },
      },
      include: { lines: true },
    });

    return entry;
  }

  private async resolveCardPayableSubAccountTitle(
    tx: PrismaTx,
    paymentEvent: PaymentEvent,
  ): Promise<string> {
    const preset = paymentEvent.subAccountTitle?.trim();
    if (preset) return preset;

    if (paymentEvent.paymentCardId) {
      const card = await tx.corporationPaymentCard.findFirst({
        where: {
          id: paymentEvent.paymentCardId,
          corporationId: paymentEvent.corporationId,
          cardType: CorporationCardType.CREDIT,
          isActive: true,
        },
        select: {
          payableSubAccountTitle: true,
          issuerName: true,
        },
      });
      if (card) {
        return resolvePayableSubAccountTitleForCard(card);
      }
    }

    return CARD_PAYABLE_SUB;
  }

  private toWholeWon(value: unknown): number {
    if (value == null) return 0;
    if (typeof value === 'number') return Math.round(value);
    if (typeof value === 'object' && value !== null && 'toNumber' in value) {
      return Math.round((value as { toNumber: () => number }).toNumber());
    }
    return Math.round(Number(value));
  }
}
