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
  formSelection: string;
  totalSalary: string;
  dailyWorkerTotal: string;
  under60HourTotal: string;
  employeeCount: number;
  filedMonthCount: number;
  setupLines: InsuranceTotalSalaryEdiFieldLine[];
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

function formatEdiDate(value: Date | null): string | null {
  if (!value) return null;
  const y = value.getUTCFullYear();
  const m = String(value.getUTCMonth() + 1).padStart(2, '0');
  const d = String(value.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatZeroOrAmount(n: number, label: string): string {
  if (n === 0) return `0원 (${label})`;
  return formatWon(n);
}

function buildEmployeeFields(row: {
  payeeName: string;
  annualGrossSalary: number;
  hiredAt: Date | null;
  terminatedAt: Date | null;
  isMidYearResignation: boolean;
}): InsuranceTotalSalaryEdiFieldLine[] {
  const amount = formatWon(row.annualGrossSalary);
  const fields: InsuranceTotalSalaryEdiFieldLine[] = [
    { code: '/', label: '성명', value: row.payeeName },
    {
      code: '/',
      label: '주민(외국인) 등록번호',
      value: 'EDI에서 입력',
      hint: '앱에 저장하지 않습니다',
    },
    { code: '/', label: '(산재) 연간보수총액', value: amount },
    {
      code: '/',
      label: '(고용)실업급여 연간보수총액',
      value: amount,
      hint: '상용직 — 산재와 동일 금액',
    },
    {
      code: '/',
      label: '(고용)고용안정·직업능력 연간보수총액',
      value: amount,
      hint: '상용직 — 산재와 동일 금액',
    },
  ];

  const hiredLabel = formatEdiDate(row.hiredAt);
  if (hiredLabel) {
    fields.push(
      {
        code: '/',
        label: '산재 취득일(전입일)',
        value: hiredLabel,
        hint: 'EDI 대상자 목록과 대조',
      },
      {
        code: '/',
        label: '고용 취득일(전입일)',
        value: hiredLabel,
      },
    );
  }

  if (row.isMidYearResignation && row.terminatedAt) {
    const transferOut = formatEdiDate(row.terminatedAt)!;
    fields.push(
      {
        code: '/',
        label: '산재 전보일(전출일)',
        value: transferOut,
        hint: '귀속연도 중도퇴사',
      },
      {
        code: '/',
        label: '고용 전보일(전출일)',
        value: transferOut,
      },
    );
  }

  return fields;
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
    fields: buildEmployeeFields(row),
  }));

  const setupLines: InsuranceTotalSalaryEdiFieldLine[] = [
    {
      code: '/',
      label: '보수총액신고',
      value: '보수총액신고 (10601)',
    },
    {
      code: '/',
      label: '보험년도',
      value: formatEmployedTaxYearLabel(aggregation.fiscalYear),
    },
    { code: '/', label: '작성방식', value: '화면입력' },
    {
      code: '/',
      label: '합산 근거',
      value: `FILED 급여대장 ${aggregation.filedMonths.length}개월`,
    },
  ];

  const summaryLines: InsuranceTotalSalaryEdiFieldLine[] = [
    {
      code: '/',
      label: '일반근로자 수',
      value: `${aggregation.totals.employeeCount}명`,
    },
    {
      code: '/',
      label: '일반근로자 보수총액 합계',
      value: formatWon(aggregation.totals.totalSalary),
    },
    {
      code: '/',
      label: '일용근로자 — 산재보험 연간보수총액',
      value: formatZeroOrAmount(aggregation.dailyWorkerTotal, '해당 없음'),
    },
    {
      code: '/',
      label: '일용근로자 — 고용보험 연간보수총액',
      value: formatZeroOrAmount(aggregation.dailyWorkerTotal, '해당 없음'),
    },
    {
      code: '/',
      label: '월 60시간 미만 — 산재보험 연간보수총액',
      value: formatZeroOrAmount(aggregation.under60HourTotal, '해당 없음'),
    },
  ];

  const footnotes: string[] = [];
  if (aggregation.missingMonths.length > 0) {
    footnotes.push(
      `${aggregation.missingMonths.join(', ')}월 급여대장이 아직 FILED가 아닙니다. 누락 월이 있으면 합계가 달라질 수 있습니다.`,
    );
  }
  if (aggregation.employees.length === 0) {
    footnotes.push(
      '근로자가 없으면 EDI에서 「보수총액신고 대상근로자 없음」을 선택하고 접수합니다.',
    );
  } else {
    footnotes.push(
      'EDI 대상자 목록을 먼저 받은 뒤, 성명으로 대조하여 연간보수총액을 입력합니다.',
    );
  }
  footnotes.push(
    '부과부호·건설·벌목업·종사자코드는 EDI 대상자 목록 값을 따릅니다.',
  );
  footnotes.push(
    '일용·월 60시간 미만 합계는 MVP에서 0입니다. 해당 지급이 있으면 추후 반영됩니다.',
  );

  return {
    form: 'INSURANCE_TOTAL_SALARY',
    fiscalYear: aggregation.fiscalYear,
    filingYear: due.year,
    filingMonth: due.month,
    fiscalYearLabel: formatEmployedTaxYearLabel(aggregation.fiscalYear),
    filingDueLabel: formatEmployedFilingDueLabel(aggregation.fiscalYear),
    formSelection: '보수총액신고 (10601)',
    totalSalary: money(aggregation.totals.totalSalary),
    dailyWorkerTotal: money(aggregation.dailyWorkerTotal),
    under60HourTotal: money(aggregation.under60HourTotal),
    employeeCount: aggregation.totals.employeeCount,
    filedMonthCount: aggregation.filedMonths.length,
    setupLines,
    employeeBlocks,
    summaryLines,
    footnotes,
    guideMessage: `${formatEmployedTaxYearLabel(aggregation.fiscalYear)} 귀속 — 아래 칸에 맞춰 EDI에 입력하세요.`,
  };
}
