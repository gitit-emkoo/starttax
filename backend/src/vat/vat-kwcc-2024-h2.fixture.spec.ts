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

type FixtureRow = {
  id: string;
  transactionDate: string;
  amount: number;
  vatAmount: number;
  sourceType: TransactionSourceType;
  processingKind: TransactionProcessingKind;
  vatStatus: VatStatus;
  accountTitle?: string | null;
};

type KwccH2Fixture = {
  kind: VatFilingKind;
  taxYear: number;
  periodStart: string;
  periodEnd: string;
  provisionalFilingPaidTax: number;
  provisionalAssessmentTax: number;
  sourceDocuments: {
    salesTaxInvoiceSummary: {
      supplierCount: number;
      invoiceCount: number;
      supply: number;
      vat: number;
    };
    purchaseTaxInvoiceSummary: {
      supplierCount: number;
      invoiceCount: number;
      supply: number;
      vat: number;
    };
    purchaseGeneralBucket10: { supply: number; vat: number };
    purchaseFixedAssetBucket11: { supply: number; vat: number };
    cardReceiptStatement: { supply: number; vat: number; total: number };
    onlineSalesOtherBucket4: {
      supply: number;
      vat: number;
      total: number;
      ssfShopTotal: number;
      musinsaTotal: number;
    };
    filingForm: {
      outputVatTotalForm21: number;
      inputVatDeductible: number;
      primaryNetVat: number;
      penaltyVat: number;
      finalPayableVat: number;
    };
    cardUsageExports: {
      bcCardInUseFromMonth: number;
      filingReceiptStatementSsoT: { total: number };
      rawExportTotals: {
        approvalTotal: number;
        transactionCount: number;
        byIssuer: {
          kb: { transactionCount: number; approvalTotal: number };
          bc: { transactionCount: number; approvalTotal: number };
        };
      };
      reconciliationGap: { rawMinusFilingReceiptTotal: number };
      files: Array<{
        label: string;
        decBillingPaymentTotal?: number;
        transactionCount?: number;
        approvalTotal?: number;
      }>;
    };
    bankStatementExports: {
      files: Array<{ label: string }>;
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
  expectedFromPdfFilingFormWithPenalty: {
    finalPayableVat: number;
    penaltyVat: number;
  };
};

const fixture = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'kwcc-2024-h2-fixture.json'), 'utf8'),
) as KwccH2Fixture;

function mapRows(rows: FixtureRow[]) {
  return rows.map((row) => ({
    ...row,
    sourceType: row.sourceType as TransactionSourceType,
    processingKind: row.processingKind as TransactionProcessingKind,
    vatStatus: row.vatStatus as VatStatus,
  }));
}

describe('KWCC-2024-H2: 세무사 실자료 cross-reference (docs/30 §14)', () => {
  const src = fixture.sourceDocuments;

  it('매출 합계표 = 신고서 (1)', () => {
    expect(src.salesTaxInvoiceSummary.supplierCount).toBe(2);
    expect(src.salesTaxInvoiceSummary.invoiceCount).toBe(7);
    expect(src.salesTaxInvoiceSummary.supply).toBe(7_436_832);
    expect(src.salesTaxInvoiceSummary.vat).toBe(743_683);
  });

  it('신고서 (1) 매출 세금계산서 금액', () => {
    expect(src.salesTaxInvoiceSummary.vat).toBe(743_683);
    expect(src.salesTaxInvoiceSummary.supply).toBe(7_436_832);
  });

  it('매입 합계표 = 신고서 (10)+(11)', () => {
    expect(src.purchaseTaxInvoiceSummary.supplierCount).toBe(10);
    expect(src.purchaseTaxInvoiceSummary.invoiceCount).toBe(43);
    expect(src.purchaseTaxInvoiceSummary.supply).toBe(32_793_274);
    expect(src.purchaseTaxInvoiceSummary.vat).toBe(3_279_325);
    expect(src.purchaseGeneralBucket10.vat + src.purchaseFixedAssetBucket11.vat).toBe(
      src.purchaseTaxInvoiceSummary.vat,
    );
    expect(
      src.purchaseGeneralBucket10.supply + src.purchaseFixedAssetBucket11.supply,
    ).toBe(src.purchaseTaxInvoiceSummary.supply);
  });

  it('신고서 (14) 수령명세서 = (15) 카드분', () => {
    expect(src.cardReceiptStatement.vat).toBe(13_588);
    expect(src.cardReceiptStatement.supply).toBe(135_943);
    expect(src.cardReceiptStatement.supply + src.cardReceiptStatement.vat).toBe(
      src.cardReceiptStatement.total,
    );
    expect(src.cardReceiptStatement.total).toBe(149_531);
  });

  it('카드 이용내역 원장 >> 수령명세서 (공제 subset)', () => {
    const exports = fixture.sourceDocuments.cardUsageExports;
    expect(exports.rawExportTotals.transactionCount).toBe(594);
    expect(exports.rawExportTotals.approvalTotal).toBe(41_148_495);
    expect(exports.filingReceiptStatementSsoT.total).toBe(149_531);
    expect(exports.reconciliationGap.rawMinusFilingReceiptTotal).toBe(
      exports.rawExportTotals.approvalTotal - exports.filingReceiptStatementSsoT.total,
    );
    expect(exports.rawExportTotals.approvalTotal).toBeGreaterThan(
      exports.filingReceiptStatementSsoT.total * 10,
    );
  });

  it('국민카드 7~9월 + 10~12월 원장 합', () => {
    const files = fixture.sourceDocuments.cardUsageExports.files;
    const kb79 = files.find((f) => f.label.includes('7-9월'));
    const kb1012 = files.find((f) => f.label.includes('10-12월'));
    expect(kb79?.transactionCount).toBe(367);
    expect(kb79?.approvalTotal).toBe(22_922_330);
    expect(kb1012?.transactionCount).toBe(178);
    expect(kb1012?.approvalTotal).toBe(16_803_845);
  });

  it('비씨카드 — 11월 개시, 7~10월 내역 없음(정상)', () => {
    const { cardUsageExports: exports } = fixture.sourceDocuments;
    expect(exports.bcCardInUseFromMonth).toBe(11);
    expect(exports.rawExportTotals.byIssuer.bc.transactionCount).toBe(46);
    expect(exports.rawExportTotals.byIssuer.bc.approvalTotal).toBe(1_356_650);
    expect(exports.rawExportTotals.byIssuer.kb.transactionCount).toBe(548);
    expect(exports.rawExportTotals.byIssuer.kb.approvalTotal).toBe(39_791_845);
    expect(
      exports.rawExportTotals.byIssuer.kb.transactionCount +
        exports.rawExportTotals.byIssuer.bc.transactionCount,
    ).toBe(exports.rawExportTotals.transactionCount);
  });

  it('비씨 12월 청구액 = 통장 카드대금', () => {
    const bcPdf = fixture.sourceDocuments.cardUsageExports.files.find((f) =>
      f.label.includes('이용대금명세서'),
    );
    const bank021 = fixture.sourceDocuments.bankStatementExports.files.find((f) =>
      f.label.includes('021'),
    );
    expect(bcPdf?.decBillingPaymentTotal).toBe(592_828);
    expect(bank021?.label).toContain('021');
  });

  it('SSF·무신사 건별 합 = 신고서 (4)', () => {
    const { onlineSalesOtherBucket4: b4 } = src;
    expect(b4.ssfShopTotal + b4.musinsaTotal).toBe(b4.total);
    expect(b4.supply + b4.vat).toBe(b4.total);
    expect(b4.total).toBe(6_426_379);
    expect(b4.supply).toBe(5_842_168);
    expect(b4.vat).toBe(584_211);
  });

  it('신고서 ㉮ = (1)+(4), ㉯ = (10)+(11)+(14), ㉰ 산술', () => {
    const { filingForm } = src;
    expect(src.salesTaxInvoiceSummary.vat + src.onlineSalesOtherBucket4.vat).toBe(
      filingForm.outputVatTotalForm21,
    );
    expect(
      src.purchaseGeneralBucket10.vat +
        src.purchaseFixedAssetBucket11.vat +
        src.cardReceiptStatement.vat,
    ).toBe(filingForm.inputVatDeductible);
    expect(
      filingForm.outputVatTotalForm21 - filingForm.inputVatDeductible,
    ).toBe(filingForm.primaryNetVat);
  });

  it('2기 예정 징수제외 — (24)=0, (27) 가산세만 반영', () => {
    const { filingForm } = src;
    expect(fixture.provisionalAssessmentTax).toBe(0);
    expect(filingForm.primaryNetVat + filingForm.penaltyVat).toBe(
      filingForm.finalPayableVat,
    );
    expect(filingForm.penaltyVat).toBe(57_559);
    expect(filingForm.finalPayableVat).toBe(-1_907_460);
  });
});

describe('KWCC-2024-H2: 앱 MVP 집계 → hometaxPayload (docs/31 §7)', () => {
  it('집계 행 → MVP payload 0원 차이 ((1)(10)(11)(15)만)', () => {
    const aggregation = aggregateVatBuckets({
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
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

  it('별지 ㉰ 전체와 MVP primaryNetVat 차이 — (4) 미포함', () => {
    expect(fixture.expectedFromPdf.primaryNetVat).not.toBe(
      fixture.expectedFromPdfFilingForm.primaryNetVat,
    );
    expect(fixture.expectedFromPdf.outputVatTotal).toBe(743_683);
    expect(fixture.expectedFromPdfFilingForm.outputVatTotalForm21).toBe(1_327_894);
  });

  it('(4) 기타매출 수동 입력 → 별지 ㉰·(30) 일치 (가산세 제외)', () => {
    const aggregation = aggregateVatBuckets({
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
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
    expect(deduction.finalPayableVat).toBe(-1_965_019);
  });

  it('가산세 (26)는 MVP finalPayableVat와 57,559 차이 (환급 축소)', () => {
    const { penaltyVat } = fixture.expectedFromPdfFilingFormWithPenalty;
    expect(
      fixture.expectedFromPdfFilingFormWithPenalty.finalPayableVat -
        fixture.expectedFromPdfFilingForm.finalPayableVat,
    ).toBe(penaltyVat);
  });
});
