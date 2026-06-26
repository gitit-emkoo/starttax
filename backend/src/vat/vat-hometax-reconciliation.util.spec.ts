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
};

const fixture = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 't-vat08-fixture.json'), 'utf8'),
) as {
  kind: VatFilingKind;
  taxYear: number;
  periodStart: string;
  periodEnd: string;
  provisionalFilingPaidTax: number;
  provisionalAssessmentTax: number;
  rows: FixtureRow[];
  expectedFromPdf: {
    salesTaxInvoiceVat: number;
    purchaseInvoiceVat: number;
    purchaseCardVat: number;
    nonDeductibleVat: number;
    outputVatTotal: number;
    inputVatDeductible: number;
    primaryNetVat: number;
    finalPayableVat: number;
  };
};

describe('T-VAT08: hometaxPayload vs 신고서 기대값 (docs/30 §15-5)', () => {
  it('픽스처 1건 — PDF 대조 필드 0원 차이', () => {
    const rows = (fixture.rows as FixtureRow[]).map((row) => ({
      ...row,
      sourceType: row.sourceType as TransactionSourceType,
      processingKind: row.processingKind as TransactionProcessingKind,
      vatStatus: row.vatStatus as VatStatus,
    }));

    const aggregation = aggregateVatBuckets({
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      rows,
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
});

describe('compareHometaxPayloadToExpected', () => {
  it('1원 차이면 VAT_RECONCILIATION_FAILED', () => {
    const rows = (fixture.rows as FixtureRow[]).map((row) => ({
      ...row,
      sourceType: row.sourceType as TransactionSourceType,
      processingKind: row.processingKind as TransactionProcessingKind,
      vatStatus: row.vatStatus as VatStatus,
    }));

    const aggregation = aggregateVatBuckets({
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      rows,
    });

    const payload = buildHometaxPayload({
      kind: fixture.kind as VatFilingKind,
      taxYear: fixture.taxYear,
      periodStart: fixture.periodStart,
      periodEnd: fixture.periodEnd,
      aggregation,
      provisionalFilingPaidTax: 0,
      provisionalAssessmentTax: 0,
      finalPayableVat: 1,
    });

    expect(() =>
      assertHometaxPayloadMatchesExpected(payload, fixture.expectedFromPdf),
    ).toThrow(/VAT_RECONCILIATION_FAILED/);
  });
});
