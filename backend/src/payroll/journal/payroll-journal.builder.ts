import { JournalLineSide } from '@prisma/client';
import type { JournalLineDraft } from '../../accounting/journal/journal-entry.builder';

export type PayrollJournalTotals = {
  totalGross: number;
  totalNetPay: number;
  totalWithholdingTax: number;
  totalLocalTax: number;
  totalEmployeeInsurance: number;
  totalEmployerInsurance: number;
};

export type PayrollSnapshotForJournal = {
  employeeId: string;
  employeeName: string;
  grossSalary: number;
  netPay: number;
  withholdingTax: number;
  localTax: number;
  nationalPensionEmployee: number;
  nationalPensionEmployer: number;
  healthInsuranceEmployee: number;
  healthInsuranceEmployer: number;
  longTermCareEmployee: number;
  longTermCareEmployer: number;
  employmentInsuranceEmployee: number;
  employmentInsuranceEmployer: number;
  workersCompEmployer: number;
};

export type PayrollVendorTradeNames = {
  employees: Record<string, string>;
  nps: string;
  nhis: string;
  comwel: string;
  nts: string;
  localTax: string;
};

const SALARY_ACCOUNT = '급여';
const WELFARE_ACCOUNT = '복리후생비';
const WELFARE_SUB = '4대보험회사부담';
const ACCRUED_PAYROLL = '미지급급여';
const WITHHOLDING_PAYABLE = '예수금';

function assertBalanced(lines: JournalLineDraft[], label: string): JournalLineDraft[] {
  const debitSum = lines
    .filter((l) => l.side === JournalLineSide.DEBIT)
    .reduce((s, l) => s + l.amount, 0);
  const creditSum = lines
    .filter((l) => l.side === JournalLineSide.CREDIT)
    .reduce((s, l) => s + l.amount, 0);

  if (debitSum !== creditSum) {
    throw new Error(
      `${label} 차대 불일치: 차변 ${debitSum} / 대변 ${creditSum}`,
    );
  }
  if (lines.length === 0) {
    throw new Error(`${label}에 반영할 금액이 없습니다.`);
  }
  return lines;
}

function pushAmountLine(
  lines: JournalLineDraft[],
  order: { value: number },
  params: {
    accountTitle: string;
    subAccountTitle: string | null;
    side: JournalLineSide;
    amount: number;
  },
) {
  if (params.amount <= 0) return;
  lines.push({
    lineOrder: order.value++,
    accountTitle: params.accountTitle,
    subAccountTitle: params.subAccountTitle,
    side: params.side,
    amount: params.amount,
  });
}

/** 급여 전표 — 직원별 차변 급여 / 대변 미지급급여 */
export function buildSalaryOccurrenceJournal(
  snapshots: PayrollSnapshotForJournal[],
  vendors: PayrollVendorTradeNames,
): JournalLineDraft[] {
  const lines: JournalLineDraft[] = [];
  const order = { value: 1 };

  for (const snap of snapshots) {
    const sub =
      vendors.employees[snap.employeeId]?.trim() || snap.employeeName.trim();
    pushAmountLine(lines, order, {
      accountTitle: SALARY_ACCOUNT,
      subAccountTitle: sub,
      side: JournalLineSide.DEBIT,
      amount: snap.grossSalary,
    });
    pushAmountLine(lines, order, {
      accountTitle: ACCRUED_PAYROLL,
      subAccountTitle: sub,
      side: JournalLineSide.CREDIT,
      amount: snap.netPay,
    });
  }

  if (lines.length === 0) {
    throw new Error('급여 전표에 반영할 금액이 없습니다.');
  }
  return lines;
}

/** 4대보험 전표 — 기관별 회사부담 차변 / 근로자·회사부담 각각 예수금 대변 */
export function buildInsuranceOccurrenceJournal(
  snapshots: PayrollSnapshotForJournal[],
  vendors: PayrollVendorTradeNames,
): JournalLineDraft[] {
  let npsEmployer = 0;
  let npsEmployee = 0;
  let nhisEmployer = 0;
  let nhisEmployee = 0;
  let comwelEmployer = 0;
  let comwelEmployee = 0;

  for (const snap of snapshots) {
    npsEmployer += snap.nationalPensionEmployer;
    npsEmployee += snap.nationalPensionEmployee;
    nhisEmployer += snap.healthInsuranceEmployer + snap.longTermCareEmployer;
    nhisEmployee += snap.healthInsuranceEmployee + snap.longTermCareEmployee;
    comwelEmployer += snap.employmentInsuranceEmployer + snap.workersCompEmployer;
    comwelEmployee += snap.employmentInsuranceEmployee;
  }

  const lines: JournalLineDraft[] = [];
  const order = { value: 1 };

  const agencies = [
    {
      employer: npsEmployer,
      employee: npsEmployee,
      sub: vendors.nps,
    },
    {
      employer: nhisEmployer,
      employee: nhisEmployee,
      sub: vendors.nhis,
    },
    {
      employer: comwelEmployer,
      employee: comwelEmployee,
      sub: vendors.comwel,
    },
  ];

  for (const agency of agencies) {
    pushAmountLine(lines, order, {
      accountTitle: WELFARE_ACCOUNT,
      subAccountTitle: WELFARE_SUB,
      side: JournalLineSide.DEBIT,
      amount: agency.employer,
    });
    pushAmountLine(lines, order, {
      accountTitle: WITHHOLDING_PAYABLE,
      subAccountTitle: agency.sub,
      side: JournalLineSide.CREDIT,
      amount: agency.employee,
    });
    pushAmountLine(lines, order, {
      accountTitle: WITHHOLDING_PAYABLE,
      subAccountTitle: agency.sub,
      side: JournalLineSide.CREDIT,
      amount: agency.employer,
    });
  }

  if (lines.length === 0) return [];
  return lines;
}

/** 세금 전표 — 원천세·지방세 예수금 대변 */
export function buildTaxOccurrenceJournal(
  snapshots: PayrollSnapshotForJournal[],
  vendors: PayrollVendorTradeNames,
): JournalLineDraft[] {
  let withholding = 0;
  let local = 0;
  for (const snap of snapshots) {
    withholding += snap.withholdingTax;
    local += snap.localTax;
  }

  const lines: JournalLineDraft[] = [];
  const order = { value: 1 };

  pushAmountLine(lines, order, {
    accountTitle: WITHHOLDING_PAYABLE,
    subAccountTitle: vendors.nts,
    side: JournalLineSide.CREDIT,
    amount: withholding,
  });
  pushAmountLine(lines, order, {
    accountTitle: WITHHOLDING_PAYABLE,
    subAccountTitle: vendors.localTax,
    side: JournalLineSide.CREDIT,
    amount: local,
  });

  if (lines.length === 0) {
    throw new Error('세금 전표에 반영할 금액이 없습니다.');
  }

  const creditSum = lines.reduce((s, l) => s + l.amount, 0);
  if (creditSum <= 0) {
    throw new Error('세금 전표에 반영할 금액이 없습니다.');
  }

  return lines;
}

export function aggregatePayrollJournalTotals(
  snapshots: PayrollSnapshotForJournal[],
): PayrollJournalTotals {
  return snapshots.reduce(
    (acc, snap) => ({
      totalGross: acc.totalGross + snap.grossSalary,
      totalNetPay: acc.totalNetPay + snap.netPay,
      totalWithholdingTax: acc.totalWithholdingTax + snap.withholdingTax,
      totalLocalTax: acc.totalLocalTax + snap.localTax,
      totalEmployeeInsurance:
        acc.totalEmployeeInsurance +
        snap.nationalPensionEmployee +
        snap.healthInsuranceEmployee +
        snap.longTermCareEmployee +
        snap.employmentInsuranceEmployee,
      totalEmployerInsurance:
        acc.totalEmployerInsurance +
        snap.nationalPensionEmployer +
        snap.healthInsuranceEmployer +
        snap.longTermCareEmployer +
        snap.employmentInsuranceEmployer +
        snap.workersCompEmployer,
    }),
    {
      totalGross: 0,
      totalNetPay: 0,
      totalWithholdingTax: 0,
      totalLocalTax: 0,
      totalEmployeeInsurance: 0,
      totalEmployerInsurance: 0,
    },
  );
}

/** @deprecated 레거시 1장 합본 — 신규 FILED는 3장 전표 사용 */
export function buildPayrollOccurrenceJournal(
  totals: PayrollJournalTotals,
): JournalLineDraft[] {
  const lines: JournalLineDraft[] = [];
  let order = 1;

  if (totals.totalGross > 0) {
    lines.push({
      lineOrder: order++,
      accountTitle: SALARY_ACCOUNT,
      subAccountTitle: null,
      side: JournalLineSide.DEBIT,
      amount: totals.totalGross,
    });
  }

  if (totals.totalEmployerInsurance > 0) {
    lines.push({
      lineOrder: order++,
      accountTitle: WELFARE_ACCOUNT,
      subAccountTitle: WELFARE_SUB,
      side: JournalLineSide.DEBIT,
      amount: totals.totalEmployerInsurance,
    });
  }

  if (totals.totalNetPay > 0) {
    lines.push({
      lineOrder: order++,
      accountTitle: ACCRUED_PAYROLL,
      subAccountTitle: null,
      side: JournalLineSide.CREDIT,
      amount: totals.totalNetPay,
    });
  }

  const payableTotal =
    totals.totalWithholdingTax +
    totals.totalLocalTax +
    totals.totalEmployeeInsurance +
    totals.totalEmployerInsurance;

  if (payableTotal > 0) {
    lines.push({
      lineOrder: order++,
      accountTitle: WITHHOLDING_PAYABLE,
      subAccountTitle: null,
      side: JournalLineSide.CREDIT,
      amount: payableTotal,
    });
  }

  return assertBalanced(lines, '급여 발생전표');
}
