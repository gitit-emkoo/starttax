import type { EmployedIncomeAggregation } from './employed-income-aggregation.util';
import {
  employedIncomeFilingDue,
  formatEmployedFilingDueLabel,
  formatEmployedTaxYearLabel,
} from './employed-income-period.util';
import type { PaymentStatementHometaxFieldLine } from './payment-statement-hometax-payload.util';

export type EmployedIncomeHometaxPayload = {
  form: 'EMPLOYED_INCOME';
  taxYear: number;
  filingYear: number;
  filingMonth: number;
  taxYearLabel: string;
  filingDueLabel: string;
  navPath: string;
  formSelection: string;
  totalPayment: string;
  withholdingTax: string;
  totalLocalTax: string;
  payeeCount: number;
  filedMonthCount: number;
  employeeBlocks: Array<{
    payeeName: string;
    isRepresentative: boolean;
    monthCount: number;
    grossSalary: string;
    nonTaxableAmount: string;
    taxableSalary: string;
    withholdingTax: string;
    localTax: string;
    fields: PaymentStatementHometaxFieldLine[];
  }>;
  summaryLines: PaymentStatementHometaxFieldLine[];
  footnotes: string[];
  guideMessage: string;
};

function money(n: number): string {
  return String(Math.round(n));
}

function formatWon(n: number): string {
  return `${money(n)}원`;
}

export function buildEmployedIncomeHometaxPayload(
  aggregation: EmployedIncomeAggregation,
): EmployedIncomeHometaxPayload {
  const due = employedIncomeFilingDue(aggregation.taxYear);
  const { totals } = aggregation;

  const employeeBlocks = aggregation.employees.map((row) => ({
    payeeName: row.payeeName,
    isRepresentative: row.isRepresentative,
    monthCount: row.monthCount,
    grossSalary: money(row.grossSalary),
    nonTaxableAmount: money(row.nonTaxableAmount),
    taxableSalary: money(row.taxableSalary),
    withholdingTax: money(row.withholdingTax),
    localTax: money(row.localTax),
    fields: [
      { code: '·', label: '성명', value: row.payeeName },
      {
        code: '·',
        label: '지급월수',
        value: `${row.monthCount}개월`,
        hint: '발행된 급여대장(FILED) 월 수',
      },
      { code: '·', label: '총급여', value: formatWon(row.grossSalary) },
      { code: '·', label: '비과세', value: formatWon(row.nonTaxableAmount) },
      { code: '·', label: '과세', value: formatWon(row.taxableSalary) },
      { code: '·', label: '소득세 등', value: formatWon(row.withholdingTax) },
      { code: '·', label: '지방소득세', value: formatWon(row.localTax) },
    ],
  }));

  const summaryLines: PaymentStatementHometaxFieldLine[] = [
    { code: '·', label: '근로자 수', value: `${totals.employeeCount}명` },
    { code: '·', label: '총급여 합계', value: formatWon(totals.grossSalary) },
    {
      code: '·',
      label: '원천징수 합계',
      value: formatWon(totals.withholdingTax + totals.localTax),
    },
  ];

  const footnotes = [
    `${formatEmployedTaxYearLabel(aggregation.taxYear)} 귀속 근로소득 지급명세서는 ${formatEmployedFilingDueLabel(aggregation.taxYear)} 신고 시즌에 홈택스에서 제출합니다.`,
    '직원별·합계 숫자는 원천세 FILED 발행 급여대장을 연간 합산한 값입니다.',
    '홈택스 화면 캡처 대조 후 입력칸 매핑을 보강할 예정입니다.',
  ];

  if (aggregation.missingMonths.length > 0) {
    footnotes.unshift(
      `${aggregation.missingMonths.join(', ')}월 급여대장이 아직 FILED가 아닙니다. 연말 전까지 누락 없이 쌓이면 합계가 완성됩니다.`,
    );
  }

  return {
    form: 'EMPLOYED_INCOME',
    taxYear: aggregation.taxYear,
    filingYear: due.year,
    filingMonth: due.month,
    taxYearLabel: formatEmployedTaxYearLabel(aggregation.taxYear),
    filingDueLabel: formatEmployedFilingDueLabel(aggregation.taxYear),
    navPath:
      '홈택스 › 신고/제출 › 근로소득 지급명세서 (귀속연도 선택 후 제출)',
    formSelection: '근로소득 지급명세서',
    totalPayment: money(totals.grossSalary),
    withholdingTax: money(totals.withholdingTax),
    totalLocalTax: money(totals.localTax),
    payeeCount: totals.employeeCount,
    filedMonthCount: aggregation.filedMonths.length,
    employeeBlocks,
    summaryLines,
    footnotes,
    guideMessage:
      '발행된 급여대장(원천세 FILED)을 연간 합산한 신고값입니다. 신고 시즌에 홈택스 입력칸과 맞춰 제출하세요.',
  };
}
