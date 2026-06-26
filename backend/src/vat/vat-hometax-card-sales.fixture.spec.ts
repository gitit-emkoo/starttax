import { readFileSync } from 'fs';
import { join } from 'path';
import { aggregateVatBuckets } from './vat-bucket-aggregate.util';
import { classifyVatAggregationRow } from './vat-transaction-row.util';

type Fixture = {
  corporationBusinessNumber: string;
  periodStart: string;
  periodEnd: string;
  rows: Array<{
    id: string;
    transactionDate: string;
    amount: number;
    vatAmount: number;
    sourceType: string;
    processingKind: string;
    vatStatus: string;
    accountTitle?: string;
  }>;
  expected: {
    cardSalesSupply: number;
    cardSalesVat: number;
    outputVatTotal: number;
    bucket3Count: number;
  };
};

const fixture: Fixture = JSON.parse(
  readFileSync(
    join(__dirname, 'fixtures/hometax-card-sales-fixture.json'),
    'utf-8',
  ),
);

describe('hometax-card-sales fixture (docs/32 §2a)', () => {
  it('CARD_SALES_OCCURRENCE → bucket (3)', () => {
    for (const row of fixture.rows) {
      const result = classifyVatAggregationRow({
        id: row.id,
        sourceType: row.sourceType as never,
        processingKind: row.processingKind as never,
        vatStatus: row.vatStatus as never,
      });
      expect(result.include).toBe(true);
      if (result.include) {
        expect(result.bucket).toBe('3');
      }
    }
  });

  it('집계 — (3) 공급·세액·㉮', () => {
    const result = aggregateVatBuckets({
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      corporationBusinessNumber: fixture.corporationBusinessNumber,
      rows: fixture.rows,
    });

    expect(result.buckets['3'].transactionIds).toHaveLength(
      fixture.expected.bucket3Count,
    );
    expect(result.amounts.cardSalesSupply).toBe(fixture.expected.cardSalesSupply);
    expect(result.amounts.cardSalesVat).toBe(fixture.expected.cardSalesVat);
    expect(result.amounts.outputVatTotal).toBe(fixture.expected.outputVatTotal);
  });
});
