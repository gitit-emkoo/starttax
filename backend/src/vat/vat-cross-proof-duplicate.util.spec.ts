import {
  TransactionProcessingKind,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import { aggregateVatBuckets } from './vat-bucket-aggregate.util';
import {
  buildDuplicatePairKey,
  detectCrossProofDuplicates,
  applyCrossProofResolutions,
  supplyAmountsMatch,
  isApCrossProofRow,
  type VatCrossProofDetectionRow,
} from './vat-cross-proof-duplicate.util';
import {
  VatCrossProofDuplicateAction,
  VatCrossProofDuplicateSeverity,
} from './vat-cross-proof-duplicate.types';

function apRow(
  overrides: Partial<VatCrossProofDetectionRow> = {},
): VatCrossProofDetectionRow {
  return {
    id: 'ap-1',
    transactionDate: '2026-02-10',
    amount: 110_000,
    vatAmount: 10_000,
    sourceType: TransactionSourceType.HOMETAX_EXCEL,
    processingKind: TransactionProcessingKind.AP_OCCURRENCE,
    vatStatus: VatStatus.DEDUCTIBLE,
    vendorId: 'vendor-aws',
    merchantName: '아마존웹서비스',
    vendorTradeName: '아마존웹서비스',
    vendorAliases: [],
    ...overrides,
  };
}

function cardRow(
  overrides: Partial<VatCrossProofDetectionRow> = {},
): VatCrossProofDetectionRow {
  return {
    id: 'card-1',
    transactionDate: '2026-02-12',
    amount: 110_000,
    vatAmount: 10_000,
    sourceType: TransactionSourceType.CARD_CSV,
    processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
    vatStatus: VatStatus.DEDUCTIBLE,
    vendorId: null,
    merchantName: 'AMAZON WEB SERVICES',
    vendorTradeName: null,
    vendorAliases: [],
    ...overrides,
  };
}

describe('vat-cross-proof-duplicate.util', () => {
  it('T-VAT03: 동일 vendorId + 공급가 근접 → D1 후보', () => {
    const candidates = detectCrossProofDuplicates([
      apRow(),
      cardRow({ vendorId: 'vendor-aws' }),
    ]);

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.severity).toBe(
      VatCrossProofDuplicateSeverity.BLOCKING,
    );
    expect(candidates[0]?.recommendedAction).toBe(
      VatCrossProofDuplicateAction.KEEP_AP_EXCLUDE_CARD,
    );
  });

  it('날짜 8일 차이면 후보 제외', () => {
    const candidates = detectCrossProofDuplicates([
      apRow({ transactionDate: '2026-02-01' }),
      cardRow({ transactionDate: '2026-02-09' }),
    ]);
    expect(candidates).toHaveLength(0);
  });

  it('공급가 2% 차이면 후보 제외', () => {
    const candidates = detectCrossProofDuplicates([
      apRow({ amount: 110_000, vatAmount: 10_000 }),
      cardRow({ amount: 112_200, vatAmount: 10_200 }),
    ]);
    expect(candidates).toHaveLength(0);
  });

  it('공급가 ±1,000원 이내면 매칭', () => {
    expect(supplyAmountsMatch(100_000, 100_500)).toBe(true);
    expect(supplyAmountsMatch(100_000, 102_000)).toBe(false);
  });

  it('KEEP_AP_EXCLUDE_CARD 해소 시 카드 id 제외', () => {
    const raw = detectCrossProofDuplicates([apRow(), cardRow()]);
    const assessment = applyCrossProofResolutions(raw, [
      {
        pairKey: buildDuplicatePairKey('ap-1', 'card-1'),
        apTransactionId: 'ap-1',
        cardTransactionId: 'card-1',
        action: VatCrossProofDuplicateAction.KEEP_AP_EXCLUDE_CARD,
        resolvedAt: '2026-06-01T00:00:00.000Z',
        resolvedByUserId: 'user-1',
      },
    ]);

    expect(assessment.pendingBlockingCount).toBe(0);
    expect(assessment.excludedCardTransactionIds).toEqual(['card-1']);
  });

  it('미해결 BLOCKING은 pendingBlockingCount 증가 + 카드 집계 제외', () => {
    const raw = detectCrossProofDuplicates([
      apRow(),
      cardRow({ vendorId: 'vendor-aws' }),
    ]);
    const assessment = applyCrossProofResolutions(raw, []);
    expect(assessment.pendingBlockingCount).toBe(1);
    expect(assessment.autoExcludedBlockingCount).toBe(1);
    expect(assessment.excludedCardTransactionIds).toEqual(['card-1']);
  });

  it('T-VAT03: BLOCKING D1 — 미해결도 (15)에서 카드 제외', () => {
    const raw = detectCrossProofDuplicates([
      apRow(),
      cardRow({ vendorId: 'vendor-aws' }),
    ]);
    const assessment = applyCrossProofResolutions(raw, []);

    const result = aggregateVatBuckets({
      periodStart: '2026-01-01',
      periodEnd: '2026-03-31',
      excludedTransactionIds: new Set(assessment.excludedCardTransactionIds),
      rows: [
        {
          id: 'ap-1',
          transactionDate: '2026-02-10',
          amount: 110_000,
          vatAmount: 10_000,
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
          vatStatus: VatStatus.DEDUCTIBLE,
        },
        {
          id: 'card-1',
          transactionDate: '2026-02-12',
          amount: 110_000,
          vatAmount: 10_000,
          sourceType: TransactionSourceType.CARD_CSV,
          processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
          vatStatus: VatStatus.DEDUCTIBLE,
        },
      ],
    });

    expect(result.amounts.purchaseInvoiceVat).toBe(10_000);
    expect(result.amounts.purchaseCardVat).toBe(0);
  });

  it('미해결 WARNING은 카드 (15) 유지', () => {
    const raw = detectCrossProofDuplicates([apRow(), cardRow()]);
    expect(raw).toHaveLength(1);
    expect(raw[0]?.severity).toBe(VatCrossProofDuplicateSeverity.WARNING);

    const assessment = applyCrossProofResolutions(raw, []);
    expect(assessment.pendingWarningCount).toBe(1);
    expect(assessment.excludedCardTransactionIds).toEqual([]);
  });

  it('KEEP_BOTH 해소 시 카드 (15) 포함', () => {
    const raw = detectCrossProofDuplicates([
      apRow(),
      cardRow({ vendorId: 'vendor-aws' }),
    ]);
    const assessment = applyCrossProofResolutions(raw, [
      {
        pairKey: buildDuplicatePairKey('ap-1', 'card-1'),
        apTransactionId: 'ap-1',
        cardTransactionId: 'card-1',
        action: VatCrossProofDuplicateAction.KEEP_BOTH,
        resolvedAt: '2026-06-01T00:00:00.000Z',
        resolvedByUserId: 'user-1',
      },
    ]);

    expect(assessment.pendingBlockingCount).toBe(0);
    expect(assessment.excludedCardTransactionIds).toEqual([]);
  });

  it('종이 세금계산서 매입도 AP cross-proof 대상', () => {
    expect(
      isApCrossProofRow({
        id: 'paper-ap',
        transactionDate: '2026-02-10',
        amount: 110_000,
        vatAmount: 10_000,
        sourceType: TransactionSourceType.PAPER_TAX_INVOICE,
        processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
        vatStatus: VatStatus.DEDUCTIBLE,
        vendorId: 'vendor-1',
        merchantName: '공급자',
        vendorTradeName: '공급자',
        vendorAliases: [],
      }),
    ).toBe(true);
  });
});
