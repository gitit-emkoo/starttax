import { VatFilingKind } from '@prisma/client';
import type { VatAggregationResult } from './vat-aggregation.types';
import { getVatFilingPeriodDefinition } from './vat-filing-period.util';

export type VatHometaxPayload = {
  form: 'VAT_GENERAL_21';
  kind: VatFilingKind;
  taxYear: number;
  displayLabel: string;
  periodStart: string;
  periodEnd: string;
  lines: Array<{
    code: string;
    label: string;
    supplyAmount: string;
    vatAmount: string;
    transactionCount: number;
    transactionIds: string[];
    periodStart: string;
    periodEnd: string;
  }>;
  summary: {
    outputVatTotal: string;
    inputVatDeductible: string;
    primaryNetVat: string;
    provisionalFilingPaidTax: string;
    provisionalAssessmentTax: string;
    finalPayableVat: string;
  };
  footnotes: string[];
};

function money(n: number): string {
  return String(Math.round(n));
}

export function buildHometaxPayload(input: {
  kind: VatFilingKind;
  taxYear: number;
  periodStart: string;
  periodEnd: string;
  aggregation: VatAggregationResult;
  provisionalFilingPaidTax: number;
  provisionalAssessmentTax: number;
  finalPayableVat: number;
}): VatHometaxPayload {
  const period = getVatFilingPeriodDefinition(input.kind, input.taxYear);
  const { buckets, amounts } = input.aggregation;

  const footnotes: string[] = [];

  if (buckets['3'].transactionIds.length === 0) {
    footnotes.push(
      '카드·현금영수증 매출이 있으면 홈택스 매출 엑셀을 업로드해 (3)란을 채워 주세요.',
    );
  }

  if (amounts.otherSalesSupply > 0 || amounts.otherSalesVat > 0) {
    footnotes.push(
      '기타매출 (4)은 홈택스·종이계산서에 없는 매출(광고료·플랫폼 정산 등)만 넣었는지 확인해 주세요.',
    );
  }

  footnotes.push('앱 (1)란은 세금계산서 매출, (3)란은 홈택스 카드·현금영수증 매출 업로드분입니다.');

  if (buckets['15'].vat > 0) {
    footnotes.push(
      '카드 매입 공제세액은 수령명세서(44) 전자제출이 필요할 수 있습니다.',
    );
  }

  return {
    form: 'VAT_GENERAL_21',
    kind: input.kind,
    taxYear: input.taxYear,
    displayLabel: period.displayLabel,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    lines: [
      {
        code: '1',
        label: '세금계산서 발급분',
        supplyAmount: money(amounts.salesTaxInvoiceSupply),
        vatAmount: money(amounts.salesTaxInvoiceVat),
        transactionCount: buckets['1'].transactionIds.length,
        transactionIds: [...buckets['1'].transactionIds],
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
      },
      {
        code: '3',
        label: '신용카드·현금영수증 발행분',
        supplyAmount: money(amounts.cardSalesSupply),
        vatAmount: money(amounts.cardSalesVat),
        transactionCount: buckets['3'].transactionIds.length,
        transactionIds: [...buckets['3'].transactionIds],
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
      },
      {
        code: '4',
        label: '기타',
        supplyAmount: money(amounts.otherSalesSupply),
        vatAmount: money(amounts.otherSalesVat),
        transactionCount: 0,
        transactionIds: [],
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
      },
      {
        code: '10',
        label: '일반매입',
        supplyAmount: money(buckets['10'].supply),
        vatAmount: money(buckets['10'].vat),
        transactionCount: buckets['10'].transactionIds.length,
        transactionIds: [...buckets['10'].transactionIds],
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
      },
      {
        code: '11',
        label: '고정자산 매입',
        supplyAmount: money(buckets['11'].supply),
        vatAmount: money(buckets['11'].vat),
        transactionCount: buckets['11'].transactionIds.length,
        transactionIds: [...buckets['11'].transactionIds],
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
      },
      {
        code: '15',
        label: '그 밖의 공제매입세액',
        supplyAmount: money(buckets['15'].supply),
        vatAmount: money(amounts.purchaseCardVat),
        transactionCount: buckets['15'].transactionIds.length,
        transactionIds: [...buckets['15'].transactionIds],
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
      },
      {
        code: '17',
        label: '공제받지 못할 매입세액',
        supplyAmount: money(buckets['17'].supply),
        vatAmount: money(amounts.nonDeductibleVat),
        transactionCount: buckets['17'].transactionIds.length,
        transactionIds: [...buckets['17'].transactionIds],
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
      },
    ],
    summary: {
      outputVatTotal: money(amounts.outputVatTotal),
      inputVatDeductible: money(amounts.inputVatDeductible),
      primaryNetVat: money(amounts.primaryNetVat),
      provisionalFilingPaidTax: money(input.provisionalFilingPaidTax),
      provisionalAssessmentTax: money(input.provisionalAssessmentTax),
      finalPayableVat: money(input.finalPayableVat),
    },
    footnotes,
  };
}
