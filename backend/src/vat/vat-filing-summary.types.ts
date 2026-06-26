import type { VatCrossProofDuplicateCandidate } from './vat-cross-proof-duplicate.types';
import type { VatHometaxPayload } from './vat-hometax-payload.util';
import type {
  VatAggregationAmounts,
  VatAggregationResult,
  VatHometaxBucketCode,
  VatJournalCrossCheck,
} from './vat-aggregation.types';
import type { VatCrossProofDuplicateAssessment } from './vat-cross-proof-duplicate.types';
import type { VatEligibilityResult } from './vat-eligibility.types';

export type VatSummaryTransactionItem = {
  id: string;
  transactionDate: string;
  merchantName: string;
  totalAmount: string;
  supplyAmount: string;
  vatAmount: string;
  sourceType: string;
  processingKind: string;
  vatStatus: string | null;
};

export type VatSummaryBucketLine = {
  code: VatHometaxBucketCode;
  label: string;
  supplyAmount: string;
  vatAmount: string;
  transactionCount: number;
  periodStart: string;
  periodEnd: string;
  basisLabel: string;
  transactionIds: string[];
  transactions: VatSummaryTransactionItem[];
};

export type VatFilingSummaryResponse = {
  filing: {
    id: string;
    kind: string;
    taxYear: number;
    filingKey: string;
    displayLabel: string;
    periodRangeLabel: string;
    filingDueGuide: string;
    periodStart: string;
    periodEnd: string;
    dueDate: string;
    status: string;
    preparedAt: string | null;
    omissionCheckCompletedAt: string | null;
  };
  eligibility: VatEligibilityResult;
  provisionalAssessmentOnly: boolean;
  hometaxPayload: VatHometaxPayload | null;
  hometaxGuideMessage: string | null;
  buckets: VatSummaryBucketLine[];
  amounts: {
    salesTaxInvoiceSupply: string;
    salesTaxInvoiceVat: string;
    otherSalesSupply: string;
    otherSalesVat: string;
    outputVatTotal: string;
    purchaseInvoiceVat: string;
    purchaseFixedAssetVat: string;
    purchaseCardVat: string;
    nonDeductibleVat: string;
    inputVatDeductible: string;
    primaryNetVat: string;
    provisionalFilingPaidTax: string;
    provisionalAssessmentTax: string;
    finalPayableVat: string;
  };
  crossCheck: VatJournalCrossCheck | null;
  warnings: string[];
  duplicates: {
    pendingBlockingCount: number;
    pendingWarningCount: number;
    autoExcludedBlockingCount: number;
    excludedCardTransactionIds: string[];
    candidates: VatCrossProofDuplicateCandidate[];
  };
  /** prepare 이후 집계 결과와 DB 저장값 불일치 — 재집계 필요 */
  needsReprepare: boolean;
  omissionCheckCompletedAt: string | null;
};

export type VatFilingSummaryBuildInput = {
  periodStart: string;
  periodEnd: string;
  displayLabel: string;
  periodRangeLabel: string;
  filingDueGuide: string;
  aggregation: VatAggregationResult;
  hometaxPayload: VatHometaxPayload;
  amounts: VatAggregationAmounts;
  provisionalFilingPaidTax: number;
  provisionalAssessmentTax: number;
  finalPayableVat: number;
  duplicateAssessment: VatCrossProofDuplicateAssessment;
  transactionsById: Map<string, VatSummaryTransactionItem>;
  storedAmounts?: {
    salesTaxInvoiceSupply: number;
    salesTaxInvoiceVat: number;
    outputVatTotal: number;
    purchaseInvoiceVat: number;
    purchaseFixedAssetVat?: number;
    purchaseCardVat: number;
    nonDeductibleVat: number;
    inputVatDeductible: number;
    primaryNetVat: number;
    provisionalFilingPaidTax: number;
    provisionalAssessmentTax?: number;
    otherSalesSupply?: number;
    otherSalesVat?: number;
    finalPayableVat: number;
  } | null;
  preparedAt: Date | null;
};
