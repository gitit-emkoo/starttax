import {
  TransactionProcessingKind,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import { normalizeMerchant } from '../accounting/rules/merchant/merchant-normalizer';
import { normalizeMerchantKey } from '../reconciliation/ap-settlement/ap-payment-matching.util';
import { resolveRowAmounts } from './vat-transaction-row.util';
import {
  VatCrossProofDuplicateAction,
  VatCrossProofDuplicateCandidate,
  VatCrossProofDuplicateResolution,
  VatCrossProofDuplicateSeverity,
  type VatCrossProofDuplicateAssessment,
} from './vat-cross-proof-duplicate.types';

export const VAT_CROSS_PROOF_DATE_WINDOW_DAYS = 7;
export const VAT_CROSS_PROOF_SUPPLY_TOLERANCE_AMOUNT = 1_000;
export const VAT_CROSS_PROOF_SUPPLY_TOLERANCE_RATIO = 0.01;

const AP_SOURCE_TYPES = new Set<TransactionSourceType>([
  TransactionSourceType.TAX_INVOICE,
  TransactionSourceType.HOMETAX_EXCEL,
  TransactionSourceType.PAPER_TAX_INVOICE,
]);

export type VatCrossProofDetectionRow = {
  id: string;
  transactionDate: string;
  amount: number;
  vatAmount: number | null;
  sourceType: TransactionSourceType;
  processingKind: TransactionProcessingKind;
  vatStatus: VatStatus | null;
  vendorId: string | null;
  merchantName: string;
  vendorTradeName: string | null;
  vendorAliases: string[];
};

export function buildDuplicatePairKey(
  apTransactionId: string,
  cardTransactionId: string,
): string {
  return [apTransactionId, cardTransactionId].sort().join(':');
}

function daysBetween(left: string, right: string): number {
  const a = new Date(`${left}T00:00:00.000Z`).getTime();
  const b = new Date(`${right}T00:00:00.000Z`).getTime();
  return Math.abs(a - b) / 86_400_000;
}

export function supplyAmountsMatch(left: number, right: number): boolean {
  const diff = Math.abs(left - right);
  if (diff <= VAT_CROSS_PROOF_SUPPLY_TOLERANCE_AMOUNT) {
    return true;
  }
  const base = Math.max(left, right, 1);
  return diff / base <= VAT_CROSS_PROOF_SUPPLY_TOLERANCE_RATIO;
}

function resolveSupplyAmount(row: VatCrossProofDetectionRow): number {
  return resolveRowAmounts(row.amount, row.vatAmount).supply;
}

function resolveVatAmount(row: VatCrossProofDetectionRow): number {
  return resolveRowAmounts(row.amount, row.vatAmount).vat;
}

export function isApCrossProofRow(row: VatCrossProofDetectionRow): boolean {
  if (row.vatStatus !== VatStatus.DEDUCTIBLE) {
    return false;
  }

  if (
    row.processingKind === TransactionProcessingKind.AP_OCCURRENCE &&
    AP_SOURCE_TYPES.has(row.sourceType)
  ) {
    return true;
  }

  return (
    row.processingKind === TransactionProcessingKind.EXPENSE_OCCURRENCE &&
    row.sourceType === TransactionSourceType.PAPER_TAX_INVOICE
  );
}

export function isCardCrossProofRow(row: VatCrossProofDetectionRow): boolean {
  return (
    row.processingKind === TransactionProcessingKind.EXPENSE_OCCURRENCE &&
    row.sourceType === TransactionSourceType.CARD_CSV &&
    row.vatStatus === VatStatus.DEDUCTIBLE
  );
}

export function matchCrossProofMerchant(
  ap: VatCrossProofDetectionRow,
  card: VatCrossProofDetectionRow,
):
  | { matched: false }
  | {
      matched: true;
      reason: 'VENDOR_ID' | 'VENDOR_TRADE_NAME' | 'MERCHANT_NAME';
      severity: VatCrossProofDuplicateSeverity;
    } {
  if (ap.vendorId && card.vendorId && ap.vendorId === card.vendorId) {
    return {
      matched: true,
      reason: 'VENDOR_ID',
      severity: VatCrossProofDuplicateSeverity.BLOCKING,
    };
  }

  if (ap.vendorId && ap.vendorTradeName) {
    const cardKey = normalizeMerchantKey(card.merchantName);
    const names = [ap.vendorTradeName, ...ap.vendorAliases]
      .map((name) => normalizeMerchantKey(name))
      .filter((name) => name.length >= 2);

    if (names.some((name) => cardKey.includes(name) || name.includes(cardKey))) {
      return {
        matched: true,
        reason: 'VENDOR_TRADE_NAME',
        severity: VatCrossProofDuplicateSeverity.BLOCKING,
      };
    }
  }

  const apNorm = normalizeMerchant(ap.merchantName);
  const cardNorm = normalizeMerchant(card.merchantName);

  if (
    apNorm.canonical &&
    cardNorm.canonical &&
    apNorm.canonical === cardNorm.canonical
  ) {
    return {
      matched: true,
      reason: 'MERCHANT_NAME',
      severity: VatCrossProofDuplicateSeverity.WARNING,
    };
  }

  const apKey = normalizeMerchantKey(ap.merchantName);
  const cardKey = normalizeMerchantKey(card.merchantName);
  if (
    apKey.length >= 4 &&
    cardKey.length >= 4 &&
    (apKey === cardKey || apKey.includes(cardKey) || cardKey.includes(apKey))
  ) {
    return {
      matched: true,
      reason: 'MERCHANT_NAME',
      severity: VatCrossProofDuplicateSeverity.WARNING,
    };
  }

  return { matched: false };
}

export function detectCrossProofDuplicates(
  rows: VatCrossProofDetectionRow[],
): Omit<VatCrossProofDuplicateCandidate, 'resolution'>[] {
  const apRows = rows.filter(isApCrossProofRow);
  const cardRows = rows.filter(isCardCrossProofRow);
  const candidates: Omit<VatCrossProofDuplicateCandidate, 'resolution'>[] = [];
  const seen = new Set<string>();

  for (const ap of apRows) {
    for (const card of cardRows) {
      if (daysBetween(ap.transactionDate, card.transactionDate) > VAT_CROSS_PROOF_DATE_WINDOW_DAYS) {
        continue;
      }

      const merchantMatch = matchCrossProofMerchant(ap, card);
      if (!merchantMatch.matched) {
        continue;
      }

      const apSupply = resolveSupplyAmount(ap);
      const cardSupply = resolveSupplyAmount(card);
      if (!supplyAmountsMatch(apSupply, cardSupply)) {
        continue;
      }

      const pairKey = buildDuplicatePairKey(ap.id, card.id);
      if (seen.has(pairKey)) {
        continue;
      }
      seen.add(pairKey);

      candidates.push({
        pairKey,
        apTransactionId: ap.id,
        cardTransactionId: card.id,
        severity: merchantMatch.severity,
        apTransactionDate: ap.transactionDate,
        cardTransactionDate: card.transactionDate,
        apMerchantName: ap.merchantName,
        cardMerchantName: card.merchantName,
        apSupplyAmount: apSupply,
        cardSupplyAmount: cardSupply,
        apVatAmount: resolveVatAmount(ap),
        cardVatAmount: resolveVatAmount(card),
        vendorId: ap.vendorId ?? card.vendorId,
        matchReason: merchantMatch.reason,
        recommendedAction: VatCrossProofDuplicateAction.KEEP_AP_EXCLUDE_CARD,
      });
    }
  }

  return candidates;
}

export function buildCrossProofAutoExclusionWarning(
  excludedCount: number,
  pendingBlockingCount: number,
): string {
  return `교차 중복 의심 ${excludedCount}건의 카드 매입은 (15) 집계에서 제외(세금계산서 우선)되었습니다. BLOCKING ${pendingBlockingCount}건을 확인·해소해 주세요.`;
}

export function applyCrossProofResolutions(
  candidates: Omit<VatCrossProofDuplicateCandidate, 'resolution'>[],
  resolutions: VatCrossProofDuplicateResolution[],
): VatCrossProofDuplicateAssessment {
  const resolutionByPair = new Map(
    resolutions.map((resolution) => [resolution.pairKey, resolution]),
  );

  const enriched: VatCrossProofDuplicateCandidate[] = candidates.map(
    (candidate) => ({
      ...candidate,
      resolution: resolutionByPair.get(candidate.pairKey) ?? null,
    }),
  );

  const excludedCardTransactionIds = new Set<string>();
  let autoExcludedBlockingCount = 0;
  let pendingBlockingCount = 0;
  let pendingWarningCount = 0;

  for (const candidate of enriched) {
    if (candidate.resolution?.action === VatCrossProofDuplicateAction.KEEP_AP_EXCLUDE_CARD) {
      excludedCardTransactionIds.add(candidate.cardTransactionId);
      continue;
    }

    if (candidate.resolution?.action === VatCrossProofDuplicateAction.KEEP_BOTH) {
      continue;
    }

    if (candidate.severity === VatCrossProofDuplicateSeverity.BLOCKING) {
      excludedCardTransactionIds.add(candidate.cardTransactionId);
      autoExcludedBlockingCount += 1;
      pendingBlockingCount += 1;
      continue;
    }

    pendingWarningCount += 1;
  }

  return {
    candidates: enriched,
    pendingBlockingCount,
    pendingWarningCount,
    autoExcludedBlockingCount,
    excludedCardTransactionIds: [...excludedCardTransactionIds],
  };
}
