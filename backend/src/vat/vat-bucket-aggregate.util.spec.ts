import {
  TransactionProcessingKind,
  TransactionSourceType,
  VatFilingKind,
  VatStatus,
} from '@prisma/client';
import {
  aggregateVatBuckets,
  buildJournalCrossCheck,
} from './vat-bucket-aggregate.util';
import { computeFinalPayableVat } from './vat-aggregation.types';

const baseRow = {
  transactionDate: '2026-02-15',
  amount: 110_000,
  vatAmount: 10_000,
  vatStatus: VatStatus.DEDUCTIBLE,
};

describe('aggregateVatBuckets (docs/30 §4-6)', () => {
  it('T-VAT01: 매입 세금계산서 → (10)', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      rows: [
        {
          ...baseRow,
          id: 'ap-1',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        },
      ],
    });

    expect(result.amounts.purchaseInvoiceVat).toBe(10_000);
    expect(result.amounts.inputVatDeductible).toBe(10_000);
    expect(result.amounts.primaryNetVat).toBe(-10_000);
    expect(result.buckets['10'].transactionIds).toEqual(['ap-1']);
  });

  it('T-VAT02: 카드 only → (15)', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      rows: [
        {
          ...baseRow,
          id: 'card-1',
          sourceType: TransactionSourceType.CARD_CSV,
          processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
        },
      ],
    });

    expect(result.amounts.purchaseCardVat).toBe(10_000);
    expect(result.buckets['15'].transactionIds).toEqual(['card-1']);
  });

  it('T-VAT03: D1 세금계산서+카드 — 카드 제외 시 (10)만', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      excludedTransactionIds: new Set(['card-dup']),
      rows: [
        {
          ...baseRow,
          id: 'ap-aws',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        },
        {
          ...baseRow,
          id: 'card-dup',
          sourceType: TransactionSourceType.CARD_CSV,
          processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
        },
      ],
    });

    expect(result.amounts.purchaseInvoiceVat).toBe(10_000);
    expect(result.amounts.purchaseCardVat).toBe(0);
    expect(result.amounts.inputVatDeductible).toBe(10_000);
  });

  it('T-VAT04: PROVISIONAL_H1 — 3월까지만, 4월 거래 제외', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      rows: [
        {
          ...baseRow,
          id: 'mar',
          transactionDate: '2026-03-31',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        },
        {
          ...baseRow,
          id: 'apr',
          transactionDate: '2026-04-10',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        },
      ],
    });

    expect(result.buckets['10'].transactionIds).toEqual(['mar']);
    expect(result.amounts.purchaseInvoiceVat).toBe(10_000);
  });

  it('T-VAT05: FINAL_H1 — 1~6월 전체 집계 + 예정 차감', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-06-30',
      rows: [
        {
          ...baseRow,
          id: 'q1',
          transactionDate: '2026-02-01',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        },
        {
          ...baseRow,
          id: 'q2',
          transactionDate: '2026-05-01',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        },
      ],
    });

    expect(result.amounts.purchaseInvoiceVat).toBe(20_000);
    expect(result.amounts.primaryNetVat).toBe(-20_000);

    const payable = computeFinalPayableVat(
      result.amounts.primaryNetVat,
      VatFilingKind.FINAL_H1,
      5_000,
      0,
    );
    expect(payable.finalPayableVat).toBe(-25_000);
  });

  it('T-VAT06: NON_DEDUCTIBLE → (17), 대급금 집계 제외', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      rows: [
        {
          ...baseRow,
          id: 'entertain',
          vatStatus: VatStatus.NON_DEDUCTIBLE,
          sourceType: TransactionSourceType.CARD_CSV,
          processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
        },
      ],
    });

    expect(result.amounts.nonDeductibleVat).toBe(10_000);
    expect(result.amounts.purchaseCardVat).toBe(0);
    expect(result.amounts.inputVatDeductible).toBe(-10_000);
  });

  it('T-VAT07: AR 매출 + 수금 — ㉮ 1회만', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-06-30',
      rows: [
        {
          ...baseRow,
          id: 'ar-1',
          amount: 1_100_000,
          vatAmount: 100_000,
          sourceType: TransactionSourceType.TAX_INVOICE,
          processingKind: TransactionProcessingKind.AR_OCCURRENCE,
        },
        {
          ...baseRow,
          id: 'collection-1',
          amount: 1_100_000,
          vatAmount: null,
          sourceType: TransactionSourceType.BANK_CSV,
          processingKind: TransactionProcessingKind.AR_COLLECTION_CANDIDATE,
          vatStatus: VatStatus.DEDUCTIBLE,
        },
      ],
    });

    expect(result.amounts.outputVatTotal).toBe(100_000);
    expect(result.buckets['1'].transactionIds).toEqual(['ar-1']);
  });

  it('PAPER_TAX_INVOICE 매입 → (10)', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-06-30',
      rows: [
        {
          ...baseRow,
          id: 'paper-ap',
          sourceType: TransactionSourceType.PAPER_TAX_INVOICE,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        },
      ],
    });

    expect(result.amounts.purchaseInvoiceVat).toBe(10_000);
    expect(result.buckets['10'].transactionIds).toEqual(['paper-ap']);
  });

  it('PAPER_TAX_INVOICE 매출 → (1)', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-06-30',
      rows: [
        {
          ...baseRow,
          id: 'paper-ar',
          sourceType: TransactionSourceType.PAPER_TAX_INVOICE,
          processingKind: TransactionProcessingKind.AR_OCCURRENCE,
        },
      ],
    });

    expect(result.amounts.salesTaxInvoiceVat).toBe(10_000);
    expect(result.buckets['1'].transactionIds).toEqual(['paper-ar']);
  });

  it('BANK_CSV 비용·정산 전표는 집계 제외', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      rows: [
        {
          ...baseRow,
          id: 'bank-expense',
          sourceType: TransactionSourceType.BANK_CSV,
          processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
        },
      ],
    });

    expect(result.skipped).toEqual([
      { transactionId: 'bank-expense', reason: 'BANK_CSV' },
    ]);
    expect(result.amounts.inputVatDeductible).toBe(0);
  });

  it('T-VAT09: 자기거래 매입 세금계산서 → SELF_PURCHASE 제외', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      corporationBusinessNumber: '8498102606',
      rows: [
        {
          ...baseRow,
          id: 'ap-self',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
          vendorBusinessNumber: '8498102606',
        },
        {
          ...baseRow,
          id: 'ap-vendor',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
          vendorBusinessNumber: '1234567890',
        },
      ],
    });

    expect(result.skipped).toEqual([
      { transactionId: 'ap-self', reason: 'SELF_PURCHASE' },
    ]);
    expect(result.amounts.purchaseInvoiceVat).toBe(10_000);
    expect(result.buckets['10'].transactionIds).toEqual(['ap-vendor']);
    expect(result.warnings[0]).toContain('자기거래');
  });

  it('T-VAT10: accountTitle 비품 → (11) 고정자산', () => {
    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      rows: [
        {
          ...baseRow,
          id: 'ap-general',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
          accountTitle: '소모품비',
        },
        {
          ...baseRow,
          id: 'ap-fixed',
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
          accountTitle: '비품',
        },
      ],
    });

    expect(result.amounts.purchaseInvoiceVat).toBe(10_000);
    expect(result.amounts.purchaseFixedAssetVat).toBe(10_000);
    expect(result.amounts.inputVatDeductible).toBe(20_000);
    expect(result.buckets['10'].transactionIds).toEqual(['ap-general']);
    expect(result.buckets['11'].transactionIds).toEqual(['ap-fixed']);
  });
});

describe('buildJournalCrossCheck', () => {
  it('1원 이내 차이는 허용', () => {
    const check = buildJournalCrossCheck(100_000, 50_000, 100_001, 49_999);
    expect(check.isWithinTolerance).toBe(true);
  });

  it('2원 이상 차이는 불일치', () => {
    const check = buildJournalCrossCheck(100_000, 50_000, 100_003, 50_000);
    expect(check.isWithinTolerance).toBe(false);
  });
});
