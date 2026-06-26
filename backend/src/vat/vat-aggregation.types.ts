import { VatFilingKind } from '@prisma/client';

/** 별지 제21호 MVP bucket (docs/30 §4-6, docs/32 §2) */
export type VatHometaxBucketCode = '1' | '3' | '10' | '11' | '15' | '17';

export type VatBucketTotals = {
  supply: number;
  vat: number;
  transactionIds: string[];
};

export type VatBucketMap = Record<VatHometaxBucketCode, VatBucketTotals>;

export function emptyVatBuckets(): VatBucketMap {
  return {
    '1': { supply: 0, vat: 0, transactionIds: [] },
    '3': { supply: 0, vat: 0, transactionIds: [] },
    '10': { supply: 0, vat: 0, transactionIds: [] },
    '11': { supply: 0, vat: 0, transactionIds: [] },
    '15': { supply: 0, vat: 0, transactionIds: [] },
    '17': { supply: 0, vat: 0, transactionIds: [] },
  };
}

export type VatAggregationSkipReason =
  | 'OUT_OF_SCOPE'
  | 'NULL_VAT_STATUS'
  | 'BANK_CSV'
  | 'SETTLEMENT_KIND'
  | 'EXCLUDED_DUPLICATE'
  | 'SELF_PURCHASE'
  | 'EXEMPT_OR_ZERO_RATED'
  | 'NOT_IN_SCOPE';

export type VatAggregationRowInput = {
  id: string;
  transactionDate: string;
  amount: number;
  vatAmount: number | null;
  sourceType: string;
  processingKind: string;
  vatStatus: string | null;
  vendorBusinessNumber?: string | null;
  accountTitle?: string | null;
};

export type VatAggregationInput = {
  periodStart: string;
  periodEnd: string;
  rows: VatAggregationRowInput[];
  corporationBusinessNumber?: string | null;
  excludedTransactionIds?: ReadonlySet<string>;
};

export type VatAggregationAmounts = {
  salesTaxInvoiceSupply: number;
  salesTaxInvoiceVat: number;
  cardSalesSupply: number;
  cardSalesVat: number;
  /** 홈택스 (4) 기타매출 — 수동 입력 (docs/30 §7-2) */
  otherSalesSupply: number;
  otherSalesVat: number;
  outputVatTotal: number;
  purchaseInvoiceVat: number;
  purchaseFixedAssetVat: number;
  purchaseCardVat: number;
  nonDeductibleVat: number;
  inputVatDeductible: number;
  primaryNetVat: number;
};

export type VatJournalCrossCheck = {
  transactionOutputVat: number;
  journalOutputVat: number;
  transactionInputVat: number;
  journalInputVat: number;
  outputDelta: number;
  inputDelta: number;
  isWithinTolerance: boolean;
};

export type VatAggregationResult = {
  buckets: VatBucketMap;
  amounts: VatAggregationAmounts;
  skipped: Array<{ transactionId: string; reason: VatAggregationSkipReason }>;
  crossCheck: VatJournalCrossCheck | null;
  warnings: string[];
};

export type VatProvisionalDeduction = {
  provisionalFilingPaidTax: number;
  provisionalAssessmentTax: number;
  finalPayableVat: number;
};

export function computeFinalPayableVat(
  primaryNetVat: number,
  kind: VatFilingKind,
  provisionalFilingPaidTax: number,
  provisionalAssessmentTax: number,
): VatProvisionalDeduction {
  const isFinal =
    kind === VatFilingKind.FINAL_H1 || kind === VatFilingKind.FINAL_H2;

  if (!isFinal) {
    return {
      provisionalFilingPaidTax: 0,
      provisionalAssessmentTax: 0,
      finalPayableVat: primaryNetVat,
    };
  }

  const paid = Math.max(0, provisionalFilingPaidTax);
  const assessment = Math.max(0, provisionalAssessmentTax);
  return {
    provisionalFilingPaidTax: paid,
    provisionalAssessmentTax: assessment,
    finalPayableVat: primaryNetVat - paid - assessment,
  };
}
