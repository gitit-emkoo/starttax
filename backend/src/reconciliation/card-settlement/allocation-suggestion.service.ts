import { Injectable } from '@nestjs/common';
import {
  BillingCycleKind,
  CorporationCardType,
  JournalEntryKind,
  JournalEntryStatus,
  JournalLineSide,
  PaymentEventStatus,
  TransactionSourceType,
  TransactionStatus,
} from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { CorporationAccessService } from '../../common/corporation/corporation-access.service';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { resolveIssuerBillingPreset } from '../../corporations/card-billing-preset.util';
import {
  matchesRegisteredCardIssuer,
  resolveBankIssuerMatchText,
} from './bank-card-upload-routing';
import {
  assembleSuggestionResult,
  buildCardSuggestionLines,
  getSeoulYmd,
  monthKey,
} from './allocation-suggestion.util';
import { buildDefaultSettlementAllocations } from './card-settlement-allocation.util';
import type {
  AllocationSuggestionResult,
  AllocationWriteLine,
  SuggestionCardLine,
} from './allocation-suggestion.types';

function decimalToNumber(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === 'number') return Math.round(value);
  if (typeof value === 'object' && value !== null && 'toNumber' in value) {
    return Math.round((value as { toNumber: () => number }).toNumber());
  }
  return Math.round(Number(value));
}

@Injectable()
export class AllocationSuggestionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly corporationAccess: CorporationAccessService,
  ) {}

  async getSuggestion(
    corporationId: string,
    paymentEventId: string,
    actorUserId: string,
  ): Promise<AllocationSuggestionResult> {
    await this.corporationAccess.assertMember(corporationId, actorUserId);
    const event = await this.loadPaymentEventOrThrow(corporationId, paymentEventId);
    return this.buildSuggestionForEvent(event);
  }

  async buildSuggestionForEvent(event: {
    id: string;
    corporationId: string;
    paymentDate: Date;
    amount: unknown;
    cardIssuerKey: string | null;
    paymentCardId: string | null;
    bankTransaction: {
      merchantName: string | null;
      rawPayload: unknown;
      sourceFile: { corporationBankAccountId: string | null } | null;
    };
  }): Promise<AllocationSuggestionResult> {
    const totalAmount = decimalToNumber(event.amount);
    const cards = await this.resolveCardsForEvent(event);
    const usageByCardMonth = await this.loadCardUsageByMonth(
      event.corporationId,
      cards,
    );

    if (cards.length === 0) {
      const fallbackMonth = buildDefaultSettlementAllocations(
        event.paymentDate,
        totalAmount,
      );
      const cardLines: SuggestionCardLine[] = [];
      if (fallbackMonth[0]) {
        cardLines.push({
          paymentCardId: '',
          issuerName: '법인카드',
          amount: totalAmount,
          calendarMonths: fallbackMonth,
        });
      }
      return assembleSuggestionResult({
        paymentEventId: event.id,
        totalAmount,
        paymentDate: event.paymentDate,
        cardLines,
        billingPeriodKey: null,
        hasUsageData: false,
      });
    }

    const card = cards[0]!;
    const preset = resolveIssuerBillingPreset(card.issuerKey);
    const billingCycleKind =
      card.billingCycleKind ??
      preset?.billingCycleKind ??
      BillingCycleKind.CALENDAR_MONTH;
    const billingCycleStartDay =
      card.billingCycleStartDay ?? preset?.billingCycleStartDay ?? null;

    const usageByMonth = usageByCardMonth.get(card.id) ?? new Map();

    const { cardLines, billingPeriodKey } = buildCardSuggestionLines([
      {
        paymentCardId: card.id,
        issuerName: card.issuerName,
        amount: totalAmount,
        billingCycleKind,
        billingCycleStartDay,
        usageByMonth,
        paymentDate: event.paymentDate,
      },
    ]);

    const hasUsageData = usageByMonth.size > 0;

    return assembleSuggestionResult({
      paymentEventId: event.id,
      totalAmount,
      paymentDate: event.paymentDate,
      cardLines,
      billingPeriodKey,
      hasUsageData,
    });
  }

  suggestionToWriteLines(
    suggestion: AllocationSuggestionResult,
  ): AllocationWriteLine[] {
    const lines: AllocationWriteLine[] = [];

    for (const card of suggestion.cardLines) {
      for (const month of card.calendarMonths) {
        lines.push({
          year: month.year,
          month: month.month,
          amount: month.amount,
          paymentCardId: card.paymentCardId || undefined,
          billingPeriodKey: suggestion.billingPeriodKey ?? undefined,
        });
      }
    }

    if (lines.length === 0) {
      return buildDefaultSettlementAllocations(
        new Date(),
        suggestion.totalAmount,
      ).map((l) => ({ ...l }));
    }

    return lines;
  }

  private async loadPaymentEventOrThrow(
    corporationId: string,
    paymentEventId: string,
  ) {
    const event = await this.prisma.paymentEvent.findFirst({
      where: { id: paymentEventId, corporationId },
      include: {
        bankTransaction: {
          select: {
            merchantName: true,
            rawPayload: true,
            sourceFile: { select: { corporationBankAccountId: true } },
          },
        },
      },
    });

    if (!event) {
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        '카드값 납부 건을 찾을 수 없습니다.',
        HttpStatus.NOT_FOUND,
        { paymentEventId },
      );
    }

    if (event.status === PaymentEventStatus.VOID) {
      throw new AppException(
        ErrorCodes.SETTLEMENT_INVALID_STATE,
        '취소된 카드값 납부 건입니다.',
        HttpStatus.CONFLICT,
        { paymentEventId },
      );
    }

    return event;
  }

  private async resolveCardsForEvent(event: {
    corporationId: string;
    cardIssuerKey: string | null;
    paymentCardId: string | null;
    bankTransaction: {
      merchantName: string | null;
      rawPayload: unknown;
      sourceFile: { corporationBankAccountId: string | null } | null;
    };
  }) {
    if (event.paymentCardId) {
      const card = await this.prisma.corporationPaymentCard.findFirst({
        where: {
          id: event.paymentCardId,
          corporationId: event.corporationId,
          isActive: true,
        },
      });
      return card ? [card] : [];
    }

    const bankAccountId =
      event.bankTransaction.sourceFile?.corporationBankAccountId ?? null;
    const issuerMatchText = resolveBankIssuerMatchText(
      event.bankTransaction.merchantName ?? '',
      event.bankTransaction.rawPayload,
    );

    const allCreditCards = await this.prisma.corporationPaymentCard.findMany({
      where: {
        corporationId: event.corporationId,
        cardType: CorporationCardType.CREDIT,
        isActive: true,
        ...(bankAccountId ? { linkedBankAccountId: bankAccountId } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });

    const issuerMatched = allCreditCards.filter((card) =>
      matchesRegisteredCardIssuer(issuerMatchText, card),
    );

    if (issuerMatched.length === 1) {
      return issuerMatched;
    }

    if (issuerMatched.length > 1) {
      return [];
    }

    if (event.cardIssuerKey) {
      const byKey = allCreditCards.filter(
        (c) => c.issuerKey === event.cardIssuerKey,
      );
      if (byKey.length === 1) return byKey;
    }

    if (allCreditCards.length === 1) {
      return allCreditCards;
    }

    return [];
  }

  private async loadCardUsageByMonth(
    corporationId: string,
    cards: Array<{ id: string; issuerKey: string; issuerName: string }>,
  ): Promise<Map<string, Map<string, number>>> {
    const result = new Map<string, Map<string, number>>();
    for (const card of cards) {
      result.set(card.id, new Map());
    }

    const entries = await this.prisma.journalEntry.findMany({
      where: {
        corporationId,
        entryKind: JournalEntryKind.OCCURRENCE,
        status: JournalEntryStatus.CONFIRMED,
        transaction: {
          sourceType: TransactionSourceType.CARD_CSV,
          status: TransactionStatus.ACCOUNTING_CONFIRMED,
        },
      },
      select: {
        transaction: {
          select: {
            transactionDate: true,
            merchantName: true,
            rawPayload: true,
          },
        },
        lines: {
          where: {
            accountTitle: '카드미지급금',
            side: JournalLineSide.CREDIT,
          },
          select: { amount: true },
        },
      },
    });

    for (const entry of entries) {
      if (!entry.transaction || entry.lines.length === 0) continue;

      const amount = entry.lines.reduce(
        (s, l) => s + decimalToNumber(l.amount),
        0,
      );
      if (amount <= 0) continue;

      const matchedCards =
        cards.length === 1
          ? cards
          : cards.filter((card) =>
              this.transactionMatchesCard(entry.transaction!, card),
            );

      if (matchedCards.length === 0) continue;

      const { year, month } = getSeoulYmd(entry.transaction.transactionDate);
      const key = monthKey(year, month);

      for (const card of matchedCards) {
        const bucket = result.get(card.id)!;
        bucket.set(key, (bucket.get(key) ?? 0) + amount);
      }
    }

    return result;
  }

  private transactionMatchesCard(
    tx: { merchantName: string | null; rawPayload: unknown },
    card: { issuerKey: string; issuerName: string },
  ): boolean {
    const text = resolveBankIssuerMatchText(tx.merchantName ?? '', tx.rawPayload);
    return matchesRegisteredCardIssuer(text, card);
  }
}
