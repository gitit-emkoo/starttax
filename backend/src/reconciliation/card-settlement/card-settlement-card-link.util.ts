import {
  CardSettingSource,
  CorporationCardType,
  Prisma,
} from '@prisma/client';
import { getSeoulDayOfMonth } from '../../corporations/card-billing-inference.util';
import {
  disambiguateCreditMatchesByLast4,
  extractBankCardLast4Hints,
  matchesRegisteredCardIssuer,
  resolveBankIssuerMatchText,
} from './bank-card-upload-routing';
import { resolvePayableSubAccountTitleForCard } from './card-payable-sub.util';

type PrismaTx = Prisma.TransactionClient;

type CreditCardRow = {
  id: string;
  issuerKey: string;
  issuerName: string;
  cardNumberLast4: string;
  payableSubAccountTitle: string | null;
  paymentDaySource: CardSettingSource | null;
};

/** 통장 출금 POSTED 시 카드 연결·실제 출금일 기록 (사용자 결제일 입력 없음) */
export async function linkPaymentEventToCardInTx(
  tx: PrismaTx,
  params: {
    corporationId: string;
    paymentEventId: string;
    cardIssuerKey: string | null;
    paymentCardId?: string | null;
    paymentDate: Date;
    bankTransactionId: string;
  },
): Promise<void> {
  const existingEvent = await tx.paymentEvent.findUnique({
    where: { id: params.paymentEventId },
    select: {
      paymentCardId: true,
      subAccountTitle: true,
    },
  });

  if (existingEvent?.paymentCardId && existingEvent.subAccountTitle?.trim()) {
    return;
  }

  const bankTx = await tx.transactionRaw.findUnique({
    where: { id: params.bankTransactionId },
    select: {
      merchantName: true,
      rawPayload: true,
      sourceFile: { select: { corporationBankAccountId: true } },
    },
  });

  const bankAccountId = bankTx?.sourceFile?.corporationBankAccountId ?? null;
  const issuerMatchText = resolveBankIssuerMatchText(
    bankTx?.merchantName ?? '',
    bankTx?.rawPayload,
  );

  let card: CreditCardRow | null = null;

  const paymentCardId =
    params.paymentCardId?.trim() || existingEvent?.paymentCardId?.trim();
  if (paymentCardId) {
    card = await tx.corporationPaymentCard.findFirst({
      where: {
        id: paymentCardId,
        corporationId: params.corporationId,
        cardType: CorporationCardType.CREDIT,
        isActive: true,
      },
      select: {
        id: true,
        issuerKey: true,
        issuerName: true,
        cardNumberLast4: true,
        payableSubAccountTitle: true,
        paymentDaySource: true,
      },
    });
  }

  if (!card && bankAccountId) {
    const linkedCards = await tx.corporationPaymentCard.findMany({
      where: {
        corporationId: params.corporationId,
        cardType: CorporationCardType.CREDIT,
        isActive: true,
        linkedBankAccountId: bankAccountId,
      },
      select: {
        id: true,
        issuerKey: true,
        issuerName: true,
        cardNumberLast4: true,
        payableSubAccountTitle: true,
        paymentDaySource: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const issuerMatched = linkedCards.filter((row) =>
      matchesRegisteredCardIssuer(issuerMatchText, row),
    );

    const narrowed = disambiguateCreditMatchesByLast4(
      issuerMatched,
      issuerMatchText,
    );

    if (narrowed.length === 1) {
      card = narrowed[0]!;
    } else if (issuerMatched.length === 1) {
      card = issuerMatched[0]!;
    } else {
      const hints = extractBankCardLast4Hints(issuerMatchText);
      const byLast4 = linkedCards.filter((row) => hints.includes(row.cardNumberLast4));
      if (byLast4.length === 1) {
        card = byLast4[0]!;
      }
    }
  }

  if (!card) {
    const issuerKey = params.cardIssuerKey?.trim();
    if (!issuerKey) return;

    const candidates = await tx.corporationPaymentCard.findMany({
      where: {
        corporationId: params.corporationId,
        issuerKey,
        cardType: CorporationCardType.CREDIT,
        isActive: true,
        ...(bankAccountId ? { linkedBankAccountId: bankAccountId } : {}),
      },
      select: {
        id: true,
        issuerKey: true,
        issuerName: true,
        cardNumberLast4: true,
        payableSubAccountTitle: true,
        paymentDaySource: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    if (candidates.length === 1) {
      card = candidates[0]!;
    }
  }

  if (!card) return;

  const subAccountTitle = resolvePayableSubAccountTitleForCard(card);

  await tx.paymentEvent.update({
    where: { id: params.paymentEventId },
    data: {
      paymentCardId: card.id,
      subAccountTitle,
    },
  });

  const day = getSeoulDayOfMonth(params.paymentDate);
  if (day < 1 || day > 31) return;

  if (card.paymentDaySource !== CardSettingSource.USER_CONFIRMED) {
    await tx.corporationPaymentCard.update({
      where: { id: card.id },
      data: {
        paymentDayOfMonth: day,
        paymentDaySource: CardSettingSource.INFERRED_FROM_BANK,
      },
    });
  }
}
