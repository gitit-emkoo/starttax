import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  TransactionProcessingKind,
  TransactionSourceType,
  VatFilingKind,
  VatStatus,
} from '@prisma/client';
import { aggregateVatBuckets } from './vat-bucket-aggregate.util';
import {
  computeFinalPayableVat,
  type VatAggregationInput,
} from './vat-aggregation.types';
import { applyOtherSalesToAmounts } from './vat-other-sales.util';
import { buildHometaxPayload } from './vat-hometax-payload.util';
import { assertHometaxPayloadMatchesExpected } from './vat-hometax-reconciliation.util';
import {
  applyCrossProofResolutions,
  detectCrossProofDuplicates,
  type VatCrossProofDetectionRow,
} from './vat-cross-proof-duplicate.util';

type FixtureRow = {
  id: string;
  transactionDate: string;
  amount: number;
  vatAmount: number;
  sourceType: TransactionSourceType;
  processingKind: TransactionProcessingKind;
  vatStatus: VatStatus;
  vendorBusinessNumber?: string | null;
  accountTitle?: string | null;
};

type KwccFixture = {
  kind: VatFilingKind;
  taxYear: number;
  periodStart: string;
  periodEnd: string;
  provisionalFilingPaidTax: number;
  provisionalAssessmentTax: number;
  source: {
    corporation: string;
    businessNumber: string;
  };
  sourceDocuments: {
    salesTaxInvoiceSummary: {
      supply: number;
      vat: number;
      invoiceCount: number;
    };
    purchaseTaxInvoiceSummary: { supply: number; vat: number };
    purchaseGeneralBucket10: { supply: number; vat: number };
    purchaseFixedAssetBucket11: { supply: number; vat: number };
    cardReceiptStatement: { supply: number; vat: number; invoiceCount: number };
    onlineSalesOtherBucket4: { supply: number; vat: number; total: number };
    initialFiling: {
      outputVatTotalForm21: number;
      inputVatDeductible: number;
      primaryNetVat: number;
      finalPayableVat: number;
    };
    amendedFiling: {
      purchaseGeneralBucket10: { vat: number };
      inputVatDeductible: number;
      primaryNetVat: number;
      penaltyVat: number;
    };
  };
  rows: FixtureRow[];
  expectedFromPdf: {
    salesTaxInvoiceVat: number;
    purchaseInvoiceVat: number;
    purchaseFixedAssetVat: number;
    purchaseCardVat: number;
    nonDeductibleVat: number;
    outputVatTotal: number;
    inputVatDeductible: number;
    primaryNetVat: number;
    finalPayableVat: number;
  };
  expectedFromPdfFilingForm: {
    outputVatTotalForm21: number;
    primaryNetVat: number;
    finalPayableVat: number;
  };
};

const fixture = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'kwcc-2024-h1-fixture.json'), 'utf8'),
) as KwccFixture;

function mapRows(rows: FixtureRow[]) {
  return rows.map((row) => ({
    ...row,
    sourceType: row.sourceType as TransactionSourceType,
    processingKind: row.processingKind as TransactionProcessingKind,
    vatStatus: row.vatStatus as VatStatus,
  }));
}

describe('KWCC-2024-H1: 세무사 실자료 cross-reference (docs/30 §14)', () => {
  const src = fixture.sourceDocuments;

  it('매출 합계표 = 신고서 (1)', () => {
    expect(src.salesTaxInvoiceSummary.vat).toBe(1_023_000);
    expect(src.salesTaxInvoiceSummary.supply).toBe(10_230_000);
    expect(src.salesTaxInvoiceSummary.invoiceCount).toBe(8);
  });

  it('매입 합계표 = (10)+(11)', () => {
    expect(src.purchaseGeneralBucket10.vat + src.purchaseFixedAssetBucket11.vat).toBe(
      src.purchaseTaxInvoiceSummary.vat,
    );
    expect(
      src.purchaseGeneralBucket10.supply + src.purchaseFixedAssetBucket11.supply,
    ).toBe(src.purchaseTaxInvoiceSummary.supply);
    expect(src.purchaseTaxInvoiceSummary.vat).toBe(922_510);
  });

  it('수령명세서 = 신고서 (15)', () => {
    expect(src.cardReceiptStatement.vat).toBe(111_987);
    expect(src.cardReceiptStatement.supply).toBe(1_120_353);
    expect(src.cardReceiptStatement.invoiceCount).toBe(106);
  });

  it('온라인매출 건별 합 = (4) 공급+세액', () => {
    expect(src.onlineSalesOtherBucket4.supply + src.onlineSalesOtherBucket4.vat).toBe(
      src.onlineSalesOtherBucket4.total,
    );
    expect(src.onlineSalesOtherBucket4.total).toBe(3_834_880);
  });

  it('최초 신고서 ㉰·㉯·납부(환급) 산술', () => {
    const { initialFiling } = src;
    expect(
      initialFiling.outputVatTotalForm21 - initialFiling.inputVatDeductible,
    ).toBe(initialFiling.primaryNetVat);
    expect(initialFiling.primaryNetVat - fixture.provisionalAssessmentTax).toBe(
      initialFiling.finalPayableVat,
    );
  });

  it('수정신고 — (10) VAT 28,500 감소', () => {
    expect(
      src.purchaseGeneralBucket10.vat - src.amendedFiling.purchaseGeneralBucket10.vat,
    ).toBe(28_500);
    expect(
      src.initialFiling.inputVatDeductible - src.amendedFiling.inputVatDeductible,
    ).toBe(28_500);
  });
});

describe('KWCC-2024-H1: 앱 MVP 집계 → hometaxPayload (docs/31 §7)', () => {
  it('집계 행 → MVP payload 0원 차이', () => {
    const aggregation = aggregateVatBuckets({
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      corporationBusinessNumber: fixture.source.businessNumber,
      rows: mapRows(fixture.rows),
    } satisfies VatAggregationInput);

    const deduction = computeFinalPayableVat(
      aggregation.amounts.primaryNetVat,
      fixture.kind as VatFilingKind,
      fixture.provisionalFilingPaidTax,
      fixture.provisionalAssessmentTax,
    );

    const payload = buildHometaxPayload({
      kind: fixture.kind as VatFilingKind,
      taxYear: fixture.taxYear,
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      aggregation,
      provisionalFilingPaidTax: deduction.provisionalFilingPaidTax,
      provisionalAssessmentTax: deduction.provisionalAssessmentTax,
      finalPayableVat: deduction.finalPayableVat,
    });

    expect(() =>
      assertHometaxPayloadMatchesExpected(payload, fixture.expectedFromPdf),
    ).not.toThrow();
  });

  it('예정고지 (24) → (30) finalPayableVat', () => {
    const deduction = computeFinalPayableVat(
      fixture.expectedFromPdf.primaryNetVat,
      fixture.kind as VatFilingKind,
      fixture.provisionalFilingPaidTax,
      fixture.provisionalAssessmentTax,
    );
    expect(deduction.finalPayableVat).toBe(fixture.expectedFromPdf.finalPayableVat);
    expect(fixture.expectedFromPdf.finalPayableVat).toBe(-882_497);
  });

  it('별지 ㉰ 전체와 MVP primaryNetVat 차이 문서화', () => {
    expect(fixture.expectedFromPdf.primaryNetVat).not.toBe(
      fixture.expectedFromPdfFilingForm.primaryNetVat,
    );
    expect(fixture.expectedFromPdfFilingForm.primaryNetVat).toBe(337_126);
    expect(fixture.expectedFromPdf.outputVatTotal).toBe(1_023_000);
    expect(fixture.expectedFromPdfFilingForm.outputVatTotalForm21).toBe(1_371_623);
  });

  it('(4) 기타매출 수동 입력 → 별지 ㉰·(30) 신고서 일치', () => {
    const aggregation = aggregateVatBuckets({
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      corporationBusinessNumber: fixture.source.businessNumber,
      rows: mapRows(fixture.rows),
    } satisfies VatAggregationInput);

    const adjusted = applyOtherSalesToAmounts(aggregation.amounts, {
      supplyAmount: fixture.sourceDocuments.onlineSalesOtherBucket4.supply,
      vatAmount: fixture.sourceDocuments.onlineSalesOtherBucket4.vat,
    });

    const deduction = computeFinalPayableVat(
      adjusted.primaryNetVat,
      fixture.kind as VatFilingKind,
      fixture.provisionalFilingPaidTax,
      fixture.provisionalAssessmentTax,
    );

    expect(adjusted.outputVatTotal).toBe(
      fixture.expectedFromPdfFilingForm.outputVatTotalForm21,
    );
    expect(adjusted.primaryNetVat).toBe(
      fixture.expectedFromPdfFilingForm.primaryNetVat,
    );
    expect(deduction.finalPayableVat).toBe(
      fixture.expectedFromPdfFilingForm.finalPayableVat,
    );
  });

  it('자기거래 매입 추가해도 (10) 합계 불변', () => {
    const rows = [
      ...mapRows(fixture.rows),
      {
        id: 'kwcc-self-purchase',
        transactionDate: '2024-02-01',
        amount: 1_100_000,
        vatAmount: 100_000,
        sourceType: TransactionSourceType.HOMETAX_EXCEL,
        processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        vatStatus: VatStatus.DEDUCTIBLE,
        vendorBusinessNumber: fixture.source.businessNumber,
      },
    ];

    const aggregation = aggregateVatBuckets({
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      corporationBusinessNumber: fixture.source.businessNumber,
      rows,
    });

    expect(aggregation.amounts.purchaseInvoiceVat).toBe(
      fixture.expectedFromPdf.purchaseInvoiceVat,
    );
    expect(aggregation.skipped).toContainEqual({
      transactionId: 'kwcc-self-purchase',
      reason: 'SELF_PURCHASE',
    });
  });

  it('AP+카드 D1 중복 — BLOCKING 카드는 (15)에서 자동 제외', () => {
    const duplicateAp: VatCrossProofDetectionRow = {
      id: 'kwcc-dup-ap',
      transactionDate: '2024-04-01',
      amount: 110_000,
      vatAmount: 10_000,
      sourceType: TransactionSourceType.HOMETAX_EXCEL,
      processingKind: TransactionProcessingKind.AP_OCCURRENCE,
      vatStatus: VatStatus.DEDUCTIBLE,
      vendorId: 'vendor-dup',
      merchantName: '도움자산관리',
      vendorTradeName: '도움자산관리',
      vendorAliases: [],
    };
    const duplicateCard: VatCrossProofDetectionRow = {
      id: 'kwcc-dup-card',
      transactionDate: '2024-04-02',
      amount: 110_000,
      vatAmount: 10_000,
      sourceType: TransactionSourceType.CARD_CSV,
      processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
      vatStatus: VatStatus.DEDUCTIBLE,
      vendorId: 'vendor-dup',
      merchantName: '도움자산관리',
      vendorTradeName: null,
      vendorAliases: [],
    };

    const assessment = applyCrossProofResolutions(
      detectCrossProofDuplicates([duplicateAp, duplicateCard]),
      [],
    );

    expect(assessment.excludedCardTransactionIds).toEqual(['kwcc-dup-card']);
    expect(assessment.pendingBlockingCount).toBe(1);

    const aggregation = aggregateVatBuckets({
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      corporationBusinessNumber: fixture.source.businessNumber,
      excludedTransactionIds: new Set(assessment.excludedCardTransactionIds),
      rows: [
        ...mapRows(fixture.rows),
        {
          id: duplicateAp.id,
          transactionDate: duplicateAp.transactionDate,
          amount: duplicateAp.amount,
          vatAmount: duplicateAp.vatAmount,
          sourceType: duplicateAp.sourceType,
          processingKind: duplicateAp.processingKind,
          vatStatus: duplicateAp.vatStatus,
        },
        {
          id: duplicateCard.id,
          transactionDate: duplicateCard.transactionDate,
          amount: duplicateCard.amount,
          vatAmount: duplicateCard.vatAmount,
          sourceType: duplicateCard.sourceType,
          processingKind: duplicateCard.processingKind,
          vatStatus: duplicateCard.vatStatus,
        },
      ],
    });

    expect(aggregation.amounts.purchaseCardVat).toBe(
      fixture.expectedFromPdf.purchaseCardVat,
    );
    expect(aggregation.amounts.purchaseInvoiceVat).toBe(
      fixture.expectedFromPdf.purchaseInvoiceVat + 10_000,
    );
    expect(aggregation.amounts.purchaseFixedAssetVat).toBe(
      fixture.expectedFromPdf.purchaseFixedAssetVat,
    );
  });
});
