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
  formSelection: string;
  totalPayment: string;
  withholdingTax: string;
  totalLocalTax: string;
  payeeCount: number;
  filedMonthCount: number;
  setupLines: PaymentStatementHometaxFieldLine[];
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

function buildEmployeeFields(row: {
  payeeName: string;
  monthCount: number;
  grossSalary: number;
  nonTaxableAmount: number;
  withholdingTax: number;
  localTax: number;
  isMidYearResignation: boolean;
}): PaymentStatementHometaxFieldLine[] {
  const fields: PaymentStatementHometaxFieldLine[] = [
    { code: '(6)', label: '성명', value: row.payeeName },
    {
      code: '(7)',
      label: '주민등록번호',
      value: '홈택스에서 입력',
      hint: '앱에 저장하지 않습니다',
    },
    {
      code: '(13)',
      label: '급여',
      value: formatWon(row.grossSalary),
      hint: '주(현) 근무처 — 상여 등 없으면 (21)과 동일',
    },
  ];

  if (row.nonTaxableAmount > 0) {
    fields.push({
      code: '(20)',
      label: '비과세소득계',
      value: formatWon(row.nonTaxableAmount),
    });
  }

  fields.push(
    { code: '(21)', label: '총급여', value: formatWon(row.grossSalary) },
    {
      code: '(79)',
      label: '소득세',
      value: formatWon(row.withholdingTax),
      hint: '차가감징수세액 / 주(현) 기납부',
    },
    {
      code: '(80)',
      label: '지방소득세',
      value: formatWon(row.localTax),
      hint: '차가감징수세액 / 주(현) 기납부',
    },
    {
      code: '(77)',
      label: '차가감징수세액(계)',
      value: formatWon(row.withholdingTax + row.localTax),
    },
  );

  if (row.isMidYearResignation) {
    fields.splice(2, 0, {
      code: '·',
      label: '연말정산구분',
      value: '중도퇴사',
      hint: '홈택스에서 선택',
    });
  }

  return fields;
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
    fields: buildEmployeeFields(row),
  }));

  const setupLines: PaymentStatementHometaxFieldLine[] = [
    {
      code: '·',
      label: '(지급)명세서',
      value: '근로소득 지급명세서',
    },
    { code: '·', label: '제출대상', value: '정기제출' },
    {
      code: '·',
      label: '귀속년도',
      value: formatEmployedTaxYearLabel(aggregation.taxYear),
    },
    {
      code: '·',
      label: '제출년월',
      value: formatEmployedFilingDueLabel(aggregation.taxYear),
    },
    {
      code: '·',
      label: '합산 근거',
      value: `FILED 급여대장 ${aggregation.filedMonths.length}개월`,
    },
  ];

  const summaryLines: PaymentStatementHometaxFieldLine[] = [
    { code: '·', label: '근로자 수', value: `${totals.employeeCount}명` },
    {
      code: '(21)',
      label: '총급여 합계',
      value: formatWon(totals.grossSalary),
    },
    {
      code: '(79)',
      label: '소득세 합계',
      value: formatWon(totals.withholdingTax),
    },
    {
      code: '(80)',
      label: '지방소득세 합계',
      value: formatWon(totals.localTax),
    },
    {
      code: '(77)',
      label: '차가감징수세액 합계',
      value: formatWon(totals.withholdingTax + totals.localTax),
    },
  ];

  const footnotes: string[] = [];
  if (aggregation.missingMonths.length > 0) {
    footnotes.push(
      `${aggregation.missingMonths.join(', ')}월 급여대장이 아직 FILED가 아닙니다. 누락 월이 있으면 합계가 달라질 수 있습니다.`,
    );
  }
  footnotes.push(
    '종(전) 근무처·소득/세액공제·기부금 등은 해당 없으면 0 또는 작성 생략합니다.',
  );

  return {
    form: 'EMPLOYED_INCOME',
    taxYear: aggregation.taxYear,
    filingYear: due.year,
    filingMonth: due.month,
    taxYearLabel: formatEmployedTaxYearLabel(aggregation.taxYear),
    filingDueLabel: formatEmployedFilingDueLabel(aggregation.taxYear),
    formSelection: '근로소득 지급명세서',
    totalPayment: money(totals.grossSalary),
    withholdingTax: money(totals.withholdingTax),
    totalLocalTax: money(totals.localTax),
    payeeCount: totals.employeeCount,
    filedMonthCount: aggregation.filedMonths.length,
    setupLines,
    employeeBlocks,
    summaryLines,
    footnotes,
    guideMessage: `${formatEmployedTaxYearLabel(aggregation.taxYear)} 귀속 — 아래 칸에 맞춰 홈택스에 입력하세요.`,
  };
}
