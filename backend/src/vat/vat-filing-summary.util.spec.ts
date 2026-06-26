import { emptyVatBuckets } from './vat-aggregation.types';
import {
  buildSummaryBucketLines,
  detectNeedsReprepare,
  VAT_HOMETAX_BUCKET_LABELS,
} from './vat-filing-summary.util';

describe('vat-filing-summary.util', () => {
  it('§5-3 bucket 라벨·basisLabel·drill-down', () => {
    const buckets = emptyVatBuckets();
    buckets['10'].supply = 100_000;
    buckets['10'].vat = 10_000;
    buckets['10'].transactionIds = ['tx-ap-1'];

    const lines = buildSummaryBucketLines({
      buckets,
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      transactionsById: new Map([
        [
          'tx-ap-1',
          {
            id: 'tx-ap-1',
            transactionDate: '2026-02-10',
            merchantName: 'AWS',
            totalAmount: '110000',
            supplyAmount: '100000',
            vatAmount: '10000',
            sourceType: 'HOMETAX_EXCEL',
            processingKind: 'AP_OCCURRENCE',
            vatStatus: 'DEDUCTIBLE',
          },
        ],
      ]),
    });

    const line10 = lines.find((line) => line.code === '10');
    expect(line10?.label).toBe(VAT_HOMETAX_BUCKET_LABELS['10']);
    expect(line10?.basisLabel).toBe('매입 세금계산서 1건');
    expect(line10?.transactions).toHaveLength(1);
    expect(line10?.transactionIds).toEqual(['tx-ap-1']);
  });

  it('prepare 저장값과 live 불일치 → needsReprepare', () => {
    expect(
      detectNeedsReprepare(
        {
          salesTaxInvoiceSupply: 0,
          salesTaxInvoiceVat: 0,
          cardSalesSupply: 0,
          cardSalesVat: 0,
          otherSalesSupply: 0,
          otherSalesVat: 0,
          outputVatTotal: 0,
          purchaseInvoiceVat: 10_000,
          purchaseFixedAssetVat: 0,
          purchaseCardVat: 0,
          nonDeductibleVat: 0,
          inputVatDeductible: 10_000,
          primaryNetVat: -10_000,
        },
        {
          salesTaxInvoiceSupply: 0,
          salesTaxInvoiceVat: 0,
          otherSalesSupply: 0,
          otherSalesVat: 0,
          outputVatTotal: 0,
          purchaseInvoiceVat: 9_000,
          purchaseCardVat: 0,
          nonDeductibleVat: 0,
          inputVatDeductible: 9_000,
          primaryNetVat: -9_000,
          provisionalFilingPaidTax: 0,
          finalPayableVat: -9_000,
        },
        { provisionalFilingPaidTax: 0, provisionalAssessmentTax: 0, finalPayableVat: -10_000 },
        new Date('2026-06-01'),
      ),
    ).toBe(true);
  });
});
