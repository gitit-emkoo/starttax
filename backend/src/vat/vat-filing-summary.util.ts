import type {
  VatFilingSummaryBuildInput,
  VatSummaryBucketLine,
  VatSummaryTransactionItem,
} from './vat-filing-summary.types';
import type { VatBucketMap, VatHometaxBucketCode } from './vat-aggregation.types';

export const VAT_HOMETAX_BUCKET_LABELS: Record<VatHometaxBucketCode, string> = {
  '1': '세금계산서 발급분',
  '3': '신용카드·현금영수증 발행분',
  '10': '일반매입',
  '11': '고정자산 매입',
  '15': '그 밖의 공제매입세액',
  '17': '공제받지 못할 매입세액',
};

const VAT_HOMETAX_BASIS_LABELS: Record<VatHometaxBucketCode, string> = {
  '1': '매출 세금계산서',
  '3': '홈택스 카드·현금영수증 매출',
  '10': '매입 세금계산서',
  '11': '고정자산 세금계산서',
  '15': '카드 매입',
  '17': '접대비·간이영수증 등',
};

const BUCKET_ORDER: VatHometaxBucketCode[] = ['1', '3', '10', '11', '15', '17'];

function money(n: number): string {
  return String(Math.round(n));
}

function buildBasisLabel(code: VatHometaxBucketCode, count: number): string {
  return `${VAT_HOMETAX_BASIS_LABELS[code]} ${count}건`;
}

export function buildSummaryBucketLines(input: {
  buckets: VatBucketMap;
  periodStart: string;
  periodEnd: string;
  transactionsById: Map<string, VatSummaryTransactionItem>;
}): VatSummaryBucketLine[] {
  return BUCKET_ORDER.map((code) => {
    const bucket = input.buckets[code];
    const transactions = bucket.transactionIds
      .map((id) => input.transactionsById.get(id))
      .filter((tx): tx is VatSummaryTransactionItem => tx != null);

    return {
      code,
      label: VAT_HOMETAX_BUCKET_LABELS[code],
      supplyAmount: money(bucket.supply),
      vatAmount: money(bucket.vat),
      transactionCount: bucket.transactionIds.length,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      basisLabel: buildBasisLabel(code, bucket.transactionIds.length),
      transactionIds: [...bucket.transactionIds],
      transactions,
    };
  });
}

export function detectNeedsReprepare(
  live: VatFilingSummaryBuildInput['amounts'],
  stored: VatFilingSummaryBuildInput['storedAmounts'],
  deduction: {
    provisionalFilingPaidTax: number;
    provisionalAssessmentTax: number;
    finalPayableVat: number;
  },
  preparedAt: Date | null,
): boolean {
  if (!preparedAt || !stored) {
    return false;
  }

  return (
    live.salesTaxInvoiceSupply !== stored.salesTaxInvoiceSupply ||
    live.salesTaxInvoiceVat !== stored.salesTaxInvoiceVat ||
    live.otherSalesSupply !== (stored.otherSalesSupply ?? 0) ||
    live.otherSalesVat !== (stored.otherSalesVat ?? 0) ||
    live.outputVatTotal !== stored.outputVatTotal ||
    live.purchaseInvoiceVat !== stored.purchaseInvoiceVat ||
    live.purchaseFixedAssetVat !== (stored.purchaseFixedAssetVat ?? 0) ||
    live.purchaseCardVat !== stored.purchaseCardVat ||
    live.nonDeductibleVat !== stored.nonDeductibleVat ||
    live.inputVatDeductible !== stored.inputVatDeductible ||
    live.primaryNetVat !== stored.primaryNetVat ||
    deduction.provisionalFilingPaidTax !== stored.provisionalFilingPaidTax ||
    deduction.provisionalAssessmentTax !== (stored.provisionalAssessmentTax ?? 0) ||
    deduction.finalPayableVat !== stored.finalPayableVat
  );
}

export function buildSummaryAmounts(input: VatFilingSummaryBuildInput) {
  const { amounts } = input;
  return {
    salesTaxInvoiceSupply: money(amounts.salesTaxInvoiceSupply),
    salesTaxInvoiceVat: money(amounts.salesTaxInvoiceVat),
    otherSalesSupply: money(amounts.otherSalesSupply),
    otherSalesVat: money(amounts.otherSalesVat),
    outputVatTotal: money(amounts.outputVatTotal),
    purchaseInvoiceVat: money(amounts.purchaseInvoiceVat),
    purchaseFixedAssetVat: money(amounts.purchaseFixedAssetVat),
    purchaseCardVat: money(amounts.purchaseCardVat),
    nonDeductibleVat: money(amounts.nonDeductibleVat),
    inputVatDeductible: money(amounts.inputVatDeductible),
    primaryNetVat: money(amounts.primaryNetVat),
    provisionalFilingPaidTax: money(input.provisionalFilingPaidTax),
    provisionalAssessmentTax: money(input.provisionalAssessmentTax),
    finalPayableVat: money(input.finalPayableVat),
  };
}
