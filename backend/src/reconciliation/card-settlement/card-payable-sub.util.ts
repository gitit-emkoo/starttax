import {
  CorporationCardType,
  JournalLineSide,
  Prisma,
  TransactionRaw,
  TransactionSourceType,
} from '@prisma/client';
import { buildPayableSubAccountTitle } from '../../corporations/card-billing-preset.util';
import type { JournalEntryPlan } from '../../accounting/journal/journal-entry.builder';

type PrismaTx = Prisma.TransactionClient;

/** 등록 카드 → 카드미지급금 보조(카드사 상호 축) */
export function resolvePayableSubAccountTitleForCard(card: {
  payableSubAccountTitle?: string | null;
  issuerName: string;
}): string {
  const preset = card.payableSubAccountTitle?.trim();
  if (preset) return preset;
  return buildPayableSubAccountTitle(card.issuerName);
}

/** CARD 발생 전표·상계 전표 — 카드사(거래처)별 카드미지급금 보조계정 */
export async function resolveCardPayableSubAccountTitle(
  tx: PrismaTx,
  corporationId: string,
  sourceFileId: string | null,
): Promise<string | null> {
  if (sourceFileId) {
    const sourceFile = await tx.uploadedFile.findFirst({
      where: { id: sourceFileId, corporationId },
      select: {
        corporationPaymentCardId: true,
        corporationPaymentCard: {
          select: {
            isActive: true,
            cardType: true,
            payableSubAccountTitle: true,
            issuerName: true,
          },
        },
      },
    });

    const card = sourceFile?.corporationPaymentCard;
    if (
      card?.isActive &&
      card.cardType === CorporationCardType.CREDIT &&
      card.payableSubAccountTitle?.trim()
    ) {
      return card.payableSubAccountTitle.trim();
    }
    if (card?.isActive && card.cardType === CorporationCardType.CREDIT) {
      return buildPayableSubAccountTitle(card.issuerName);
    }
  }

  const cards = await tx.corporationPaymentCard.findMany({
    where: {
      corporationId,
      cardType: CorporationCardType.CREDIT,
      isActive: true,
    },
    select: {
      payableSubAccountTitle: true,
      issuerName: true,
    },
  });

  if (cards.length !== 1) {
    return null;
  }

  const only = cards[0]!;
  return (
    only.payableSubAccountTitle?.trim() ??
    buildPayableSubAccountTitle(only.issuerName)
  );
}

export async function resolveCardPayableSubForOccurrence(
  tx: PrismaTx,
  transaction: Pick<TransactionRaw, 'corporationId' | 'sourceType' | 'sourceFileId'>,
): Promise<string | null> {
  if (transaction.sourceType !== TransactionSourceType.CARD_CSV) {
    return null;
  }

  return resolveCardPayableSubAccountTitle(
    tx,
    transaction.corporationId,
    transaction.sourceFileId,
  );
}

/** CARD 발생 전표 — 카드미지급금 대변에 카드사 보조계정 부여 */
export function applyCardPayableSubToPlan(
  plan: JournalEntryPlan,
  subAccountTitle: string,
): JournalEntryPlan {
  return {
    ...plan,
    lines: plan.lines.map((line) =>
      line.accountTitle === '카드미지급금' &&
      line.side === JournalLineSide.CREDIT
        ? { ...line, subAccountTitle }
        : line,
    ),
  };
}
