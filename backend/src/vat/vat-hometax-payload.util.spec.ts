import {
  TransactionProcessingKind,
  TransactionSourceType,
  VatFilingKind,
  VatStatus,
} from '@prisma/client';
import { buildHometaxPayload } from './vat-hometax-payload.util';
import { emptyVatBuckets } from './vat-aggregation.types';
import { aggregateVatBuckets } from './vat-bucket-aggregate.util';

describe('buildHometaxPayload (docs/31 §7)', () => {
  it('T-VAT02: 카드 (15) 있으면 수령명세서 footnote', () => {
    const aggregation = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      rows: [
        {
          id: 'card-1',
          transactionDate: '2026-02-01',
          amount: 110_000,
          vatAmount: 10_000,
          sourceType: TransactionSourceType.CARD_CSV,
          processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
          vatStatus: VatStatus.DEDUCTIBLE,
        },
      ],
    });

    const payload = buildHometaxPayload({
      kind: VatFilingKind.PROVISIONAL_H1,
      taxYear: 2026,
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      aggregation,
      provisionalFilingPaidTax: 0,
      provisionalAssessmentTax: 0,
      finalPayableVat: aggregation.amounts.primaryNetVat,
    });

    expect(payload.footnotes.some((note) => note.includes('수령명세서'))).toBe(
      true,
    );
  });

  it('㉮·㉯·㉰ summary 문자열 반영', () => {
    const buckets = emptyVatBuckets();
    buckets['1'].vat = 20_000;
    buckets['10'].vat = 5_000;

    const payload = buildHometaxPayload({
      kind: VatFilingKind.FINAL_H1,
      taxYear: 2026,
      periodStart: '2026-01-01',
      periodEnd: '2026-06-30',
      aggregation: {
        buckets,
        amounts: {
          salesTaxInvoiceSupply: 200_000,
          salesTaxInvoiceVat: 20_000,
          cardSalesSupply: 0,
          cardSalesVat: 0,
          otherSalesSupply: 0,
          otherSalesVat: 0,
          outputVatTotal: 20_000,
          purchaseInvoiceVat: 5_000,
          purchaseFixedAssetVat: 0,
          purchaseCardVat: 0,
          nonDeductibleVat: 0,
          inputVatDeductible: 5_000,
          primaryNetVat: 15_000,
        },
        skipped: [],
        crossCheck: null,
        warnings: [],
      },
      provisionalFilingPaidTax: 0,
      provisionalAssessmentTax: 0,
      finalPayableVat: 15_000,
    });

    expect(payload.summary.outputVatTotal).toBe('20000');
    expect(payload.summary.inputVatDeductible).toBe('5000');
    expect(payload.summary.primaryNetVat).toBe('15000');
    expect(payload.summary.finalPayableVat).toBe('15000');
    expect(payload.lines.some((line) => line.code === '3')).toBe(true);
    expect(payload.lines.some((line) => line.code === '4')).toBe(true);
  });
});
