import type { InsuranceTotalSalaryAggregation } from './insurance-total-salary-aggregation.util';
import {
  employedIncomeFilingDue,
  formatEmployedFilingDueLabel,
  formatEmployedTaxYearLabel,
} from '../payment-statement/employed-income-period.util';

export type InsuranceTotalSalaryEdiFieldLine = {
  code: string;
  label: string;
  value: string;
  hint?: string;
};

export type InsuranceTotalSalaryEdiPayload = {
  form: 'INSURANCE_TOTAL_SALARY';
  fiscalYear: number;
  filingYear: number;
  filingMonth: number;
  fiscalYearLabel: string;
  filingDueLabel: string;
  navPath: string;
  formSelection: string;
  totalSalary: string;
  dailyWorkerTotal: string;
  under60HourTotal: string;
  employeeCount: number;
  filedMonthCount: number;
  employeeBlocks: Array<{
    payeeName: string;
    isRepresentative: boolean;
    isTerminated: boolean;
    monthCount: number;
    annualGrossSalary: string;
    fields: InsuranceTotalSalaryEdiFieldLine[];
  }>;
  summaryLines: InsuranceTotalSalaryEdiFieldLine[];
  footnotes: string[];
  guideMessage: string;
};

function money(n: number): string {
  return String(Math.round(n));
}

function formatWon(n: number): string {
  return `${money(n)}원`;
}

export function buildInsuranceTotalSalaryEdiPayload(
  aggregation: InsuranceTotalSalaryAggregation,
): InsuranceTotalSalaryEdiPayload {
  const due = employedIncomeFilingDue(aggregation.fiscalYear);

  const employeeBlocks = aggregation.employees.map((row) => ({
    payeeName: row.payeeName,
    isRepresentative: row.isRepresentative,
    isTerminated: row.isTerminated,
    monthCount: row.monthCount,
    annualGrossSalary: money(row.annualGrossSalary),
    fields: [
      { code: '·', label: '성명', value: row.payeeName },
      {
        code: '·',
        label: '퇴사 여부',
        value: row.isTerminated ? '퇴사' : '재직',
      },
      {
        code: '·',
        label: '지급월수',
        value: `${row.monthCount}개월`,
        hint: 'FILED 급여대장 월 수',
      },
      {
        code: '·',
        label: '연간 보수총액',
        value: formatWon(row.annualGrossSalary),
      },
    ],
  }));

  const summaryLines: InsuranceTotalSalaryEdiFieldLine[] = [
    {
      code: '·',
      label: '근로자 수',
      value: `${aggregation.totals.employeeCount}명`,
    },
    {
      code: '·',
      label: '보수총액 합계',
      value: formatWon(aggregation.totals.totalSalary),
    },
    {
      code: '·',
      label: '일용근로자 총액',
      value: formatWon(aggregation.dailyWorkerTotal),
    },
    {
      code: '·',
      label: '월 60시간 미만 총액',
      value: formatWon(aggregation.under60HourTotal),
    },
  ];

  const footnotes = [
    `${formatEmployedTaxYearLabel(aggregation.fiscalYear)} 귀속 고용·산재보험 보수총액은 ${formatEmployedFilingDueLabel(aggregation.fiscalYear)}까지 토탈서비스에서 제출합니다.`,
    '직원별 금액은 원천세 FILED 발행 급여대장의 총급여를 연간 합산한 값입니다.',
    '일용·초단시간 합계는 MVP에서 0으로 표시합니다. 해당 지급이 있으면 추후 반영됩니다.',
    'EDI 화면 캡처 대조 후 입력칸 매핑을 보강할 예정입니다.',
  ];

  if (aggregation.employees.length === 0) {
    footnotes.unshift(
      '근로자가 없어도 고용·산재보험 보수총액 신고(근로자 없음)가 필요할 수 있습니다.',
    );
  }

  if (aggregation.missingMonths.length > 0) {
    footnotes.unshift(
      `${aggregation.missingMonths.join(', ')}월 급여대장이 아직 FILED가 아닙니다. 연말 전 누락 없이 쌓이면 합계가 완성됩니다.`,
    );
  }

  return {
    form: 'INSURANCE_TOTAL_SALARY',
    fiscalYear: aggregation.fiscalYear,
    filingYear: due.year,
    filingMonth: due.month,
    fiscalYearLabel: formatEmployedTaxYearLabel(aggregation.fiscalYear),
    filingDueLabel: formatEmployedFilingDueLabel(aggregation.fiscalYear),
    navPath:
      '고용·산재보험 토탈서비스 › 보수총액신고(10601) — 화면입력 또는 엑셀 업로드',
    formSelection: '보수총액신고',
    totalSalary: money(aggregation.totals.totalSalary),
    dailyWorkerTotal: money(aggregation.dailyWorkerTotal),
    under60HourTotal: money(aggregation.under60HourTotal),
    employeeCount: aggregation.totals.employeeCount,
    filedMonthCount: aggregation.filedMonths.length,
    employeeBlocks,
    summaryLines,
    footnotes,
    guideMessage:
      '발행된 급여대장(원천세 FILED)을 연간 합산한 고용·산재보험 보수총액 신고값입니다. 토탈서비스 입력칸과 맞춰 제출하세요.',
  };
}
