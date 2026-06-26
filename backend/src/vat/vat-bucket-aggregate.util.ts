import {
  emptyVatBuckets,
  type VatAggregationInput,
  type VatAggregationResult,
  type VatJournalCrossCheck,
} from './vat-aggregation.types';
import {
  classifyVatAggregationRow,
  decimalToMoney,
  resolveRowAmounts,
} from './vat-transaction-row.util';
import {
  buildSelfPurchaseExclusionWarning,
  isSelfPurchaseApRow,
} from './vat-self-purchase-exclusion.util';

export const VAT_JOURNAL_CROSS_CHECK_TOLERANCE = 1;

function isDateInPeriod(
  dateIso: string,
  periodStart: string,
  periodEnd: string,
): boolean {
  return dateIso >= periodStart && dateIso <= periodEnd;
}

function addToBucket(
  buckets: ReturnType<typeof emptyVatBuckets>,
  bucket: '1' | '3' | '10' | '11' | '15' | '17',
  transactionId: string,
  supply: number,
  vat: number,
): void {
  const target = buckets[bucket];
  target.supply += supply;
  target.vat += vat;
  target.transactionIds.push(transactionId);
}

export function aggregateVatBuckets(input: VatAggregationInput): VatAggregationResult {
  const buckets = emptyVatBuckets();
  const skipped: VatAggregationResult['skipped'] = [];
  const warnings: string[] = [];
  const excluded = input.excludedTransactionIds;

  for (const row of input.rows) {
    if (!isDateInPeriod(row.transactionDate, input.periodStart, input.periodEnd)) {
      continue;
    }

    const classification = classifyVatAggregationRow(
      {
        id: row.id,
        sourceType: row.sourceType as never,
        processingKind: row.processingKind as never,
        vatStatus: row.vatStatus as never,
        accountTitle: row.accountTitle,
      },
      excluded,
    );

    if (!classification.include) {
      skipped.push({ transactionId: row.id, reason: classification.reason });
      continue;
    }

    if (
      isSelfPurchaseApRow(
        {
          processingKind: row.processingKind as never,
          sourceType: row.sourceType as never,
          vendorBusinessNumber: row.vendorBusinessNumber,
        },
        input.corporationBusinessNumber,
      )
    ) {
      skipped.push({ transactionId: row.id, reason: 'SELF_PURCHASE' });
      continue;
    }

    const totalAmount = decimalToMoney(row.amount);
    let supply = 0;
    let vat = 0;

    try {
      const amounts = resolveRowAmounts(
        totalAmount,
        row.vatAmount != null ? decimalToMoney(row.vatAmount) : null,
      );
      supply = amounts.supply;
      vat = amounts.vat;
    } catch {
      warnings.push(`거래 ${row.id}: VAT_SUM_MISMATCH — 집계에서 제외`);
      skipped.push({ transactionId: row.id, reason: 'NOT_IN_SCOPE' });
      continue;
    }

    if (classification.bucket === '1' && vat <= 0) {
      skipped.push({ transactionId: row.id, reason: 'EXEMPT_OR_ZERO_RATED' });
      continue;
    }

    if (classification.bucket === '3' && vat <= 0) {
      skipped.push({ transactionId: row.id, reason: 'EXEMPT_OR_ZERO_RATED' });
      continue;
    }

    if (
      (classification.bucket === '10' ||
        classification.bucket === '11' ||
        classification.bucket === '15') &&
      vat <= 0
    ) {
      skipped.push({ transactionId: row.id, reason: 'EXEMPT_OR_ZERO_RATED' });
      continue;
    }

    addToBucket(buckets, classification.bucket, row.id, supply, vat);
  }

  const salesTaxInvoiceSupply = buckets['1'].supply;
  const salesTaxInvoiceVat = buckets['1'].vat;
  const cardSalesSupply = buckets['3'].supply;
  const cardSalesVat = buckets['3'].vat;
  const outputVatTotal = buckets['1'].vat + buckets['3'].vat;
  const purchaseInvoiceVat = buckets['10'].vat;
  const purchaseFixedAssetVat = buckets['11'].vat;
  const purchaseCardVat = buckets['15'].vat;
  const nonDeductibleVat = buckets['17'].vat;
  const inputVatDeductible =
    purchaseInvoiceVat +
    purchaseFixedAssetVat +
    purchaseCardVat -
    nonDeductibleVat;
  const primaryNetVat = outputVatTotal - inputVatDeductible;

  const selfPurchaseSkipped = skipped.filter(
    (entry) => entry.reason === 'SELF_PURCHASE',
  ).length;
  if (selfPurchaseSkipped > 0) {
    warnings.push(buildSelfPurchaseExclusionWarning(selfPurchaseSkipped));
  }

  return {
    buckets,
    amounts: {
      salesTaxInvoiceSupply,
      salesTaxInvoiceVat,
      cardSalesSupply,
      cardSalesVat,
      otherSalesSupply: 0,
      otherSalesVat: 0,
      outputVatTotal,
      purchaseInvoiceVat,
      purchaseFixedAssetVat,
      purchaseCardVat,
      nonDeductibleVat,
      inputVatDeductible,
      primaryNetVat,
    },
    skipped,
    crossCheck: null,
    warnings,
  };
}

export function buildJournalCrossCheck(
  transactionOutputVat: number,
  transactionInputVat: number,
  journalOutputVat: number,
  journalInputVat: number,
  tolerance = VAT_JOURNAL_CROSS_CHECK_TOLERANCE,
): VatJournalCrossCheck {
  const outputDelta = transactionOutputVat - journalOutputVat;
  const inputDelta = transactionInputVat - journalInputVat;

  return {
    transactionOutputVat,
    journalOutputVat,
    transactionInputVat,
    journalInputVat,
    outputDelta,
    inputDelta,
    isWithinTolerance:
      Math.abs(outputDelta) <= tolerance && Math.abs(inputDelta) <= tolerance,
  };
}

export function attachCrossCheckWarnings(
  result: VatAggregationResult,
  crossCheck: VatJournalCrossCheck,
): VatAggregationResult {
  const warnings = [...result.warnings];

  if (!crossCheck.isWithinTolerance) {
    if (Math.abs(crossCheck.outputDelta) > VAT_JOURNAL_CROSS_CHECK_TOLERANCE) {
      warnings.push(
        `매출세액(㉮) 전표 대조 불일치: 거래 ${crossCheck.transactionOutputVat}원 vs 전표 ${crossCheck.journalOutputVat}원`,
      );
    }
    if (Math.abs(crossCheck.inputDelta) > VAT_JOURNAL_CROSS_CHECK_TOLERANCE) {
      warnings.push(
        `매입세액(㉯) 전표 대조 불일치: 거래 ${crossCheck.transactionInputVat}원 vs 전표 ${crossCheck.journalInputVat}원`,
      );
    }
  }

  return {
    ...result,
    crossCheck,
    warnings,
  };
}
