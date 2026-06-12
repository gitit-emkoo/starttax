import { apiRequest } from '../client';

export type PayrollPaymentStatus = 'PAID' | 'ACCRUED_UNPAID';

export type InsuranceEnrolled = 'NONE' | 'REPRESENTATIVE' | 'EMPLOYEE';

export type PayrollSnapshotLine = {
  employeeId: string;
  employeeName: string;
  isRepresentative: boolean;
  grossSalary: number;
  nonTaxableAmount: number;
  taxableSalary: number;
  withholdingTax: number;
  localTax: number;
  isTaxOverridden: boolean;
  taxTableVersion: string;
  paymentStatus: PayrollPaymentStatus;
  paymentDate: string | null;
  confirmed: boolean;
  dependentFamilyCount: number;
  childrenUnder20Count: number;
  insuranceApplied: boolean;
  insuranceEnrolled: InsuranceEnrolled;
  insuranceBaseSalary: number;
  nationalPensionEmployee: number;
  healthInsuranceEmployee: number;
  longTermCareEmployee: number;
  employmentInsuranceEmployee: number;
  insuranceEmployeeTotal: number;
  nationalPensionEmployer: number;
  healthInsuranceEmployer: number;
  longTermCareEmployer: number;
  employmentInsuranceEmployer: number;
  workersCompEmployer: number;
  insuranceEmployerTotal: number;
  netPay: number;
  insuranceRateVersion: string;
  isInsuranceOverridden: boolean;
  differsFromMaster: boolean;
  differsFromMasterInsurance: boolean;
};

export type PayrollSnapshotFlowStep = 'NEED_PREPARE' | 'CONFIRM_SAME' | 'READY';

export type PayrollSnapshotData = {
  year: number;
  month: number;
  monthKey: string;
  flowStep: PayrollSnapshotFlowStep;
  lines: PayrollSnapshotLine[];
  allConfirmed: boolean;
  activeEmployeeCount: number;
};

/** @deprecated use PayrollSnapshotData */
export type PayrollMonthlyData = PayrollSnapshotData;

/** @deprecated use PayrollSnapshotLine */
export type PayrollMonthlyLine = PayrollSnapshotLine;

export type PayrollSetupStatus = {
  status: 'SETUP_REQUIRED' | 'SETUP_DONE';
  activeEmployeeCount: number;
  incompleteEmployees: Array<{
    employeeId: string;
    name: string;
    isRepresentative: boolean;
    missing: Array<'BASE_SALARY' | 'DEPENDENT_COUNT' | 'SETUP_NOT_SAVED'>;
  }>;
};

export type PayrollMonthStatus = {
  year: number;
  month: number;
  setupStatus: 'SETUP_REQUIRED' | 'SETUP_DONE';
  payrollStatus: 'NEED_PREPARE' | 'NEED_CONFIRM' | 'CONFIRMED';
  filingStatus: 'NONE' | 'DRAFT' | 'READY' | 'FILED';
  payrollExpenseStatus: 'NONE' | 'DRAFT' | 'CONFIRMED';
  status: 'NEED_CONFIRM' | 'CONFIRMED';
  activeEmployeeCount: number;
  allConfirmed: boolean;
};

export type PayrollExpenseJournalLine = {
  lineOrder: number;
  accountTitle: string;
  subAccountTitle: string | null;
  side: 'DEBIT' | 'CREDIT';
  amount: number;
};

export type PayrollExpenseJournalSheet = {
  slot: 'SALARY' | 'INSURANCE' | 'TAX';
  label: string;
  journalEntryId: string;
  lines: PayrollExpenseJournalLine[];
};

export type PayrollExpenseJournalData = {
  year: number;
  month: number;
  monthKey: string;
  status: 'NONE' | 'DRAFT' | 'CONFIRMED';
  confirmedAt: string | null;
  journalEntryId: string | null;
  totals: {
    totalGross: number;
    totalNetPay: number;
    totalWithholdingTax: number;
    totalLocalTax: number;
    totalEmployeeInsurance: number;
    totalEmployerInsurance: number;
  };
  lines: PayrollExpenseJournalLine[];
  journals: PayrollExpenseJournalSheet[];
};

export type IssuedPayrollLedgerSummary = {
  year: number;
  month: number;
  monthKey: string;
  filedAt: string | null;
  employeeCount: number;
  totalGross: number;
  withholdingTax: number;
  localTax: number;
};

export type IssuedPayrollLedgerDetail = PayrollSnapshotData & {
  issuedAt: string | null;
  filingStatus: 'FILED';
};

export type InsurancePreviewData = {
  insuranceEnrolled: InsuranceEnrolled;
  grossSalary: number;
  nonTaxableAmount: number;
  taxableSalary: number;
  withholdingTax: number;
  localTax: number;
  taxTableVersion: string;
  insuranceBaseSalary: number;
  nationalPensionEmployee: number;
  healthInsuranceEmployee: number;
  longTermCareEmployee: number;
  employmentInsuranceEmployee: number;
  insuranceEmployeeTotal: number;
  nationalPensionEmployer: number;
  healthInsuranceEmployer: number;
  longTermCareEmployer: number;
  employmentInsuranceEmployer: number;
  workersCompEmployer: number;
  insuranceEmployerTotal: number;
  insuranceRateVersion: string;
  netPay: number;
};

export type InsurancePreviewInput = {
  year: number;
  month: number;
  baseSalary: number;
  insuranceApplied: boolean;
  isRepresentative: boolean;
  defaultNonTaxableMeal?: number;
  dependentFamilyCount?: number;
  childrenUnder20Count?: number;
};

function monthQuery(year: number, month: number): string {
  return `year=${year}&month=${month}`;
}

export function getPayrollSetupStatus(): Promise<PayrollSetupStatus> {
  return apiRequest<PayrollSetupStatus>('/payroll/setup-status');
}

export function postPayrollSnapshotsPrepare(
  year: number,
  month: number,
): Promise<PayrollSnapshotData> {
  return apiRequest<PayrollSnapshotData>('/payroll/snapshots/prepare', {
    method: 'POST',
    body: JSON.stringify({ year, month }),
  });
}

export function getPayrollSnapshots(
  year: number,
  month: number,
): Promise<PayrollSnapshotData> {
  return apiRequest<PayrollSnapshotData>(
    `/payroll/snapshots?${monthQuery(year, month)}`,
  );
}

export function putPayrollSnapshots(input: {
  year: number;
  month: number;
  lines: Array<{
    employeeId: string;
    grossSalary: number;
    nonTaxableAmount: number;
    paymentStatus: PayrollPaymentStatus;
    paymentDate?: string;
    withholdingTax?: number;
    localTax?: number;
    isTaxOverridden?: boolean;
    recalculate?: boolean;
    updateMaster?: boolean;
    isInsuranceOverridden?: boolean;
    resetInsuranceOverride?: boolean;
    nationalPensionEmployee?: number;
    healthInsuranceEmployee?: number;
    longTermCareEmployee?: number;
    employmentInsuranceEmployee?: number;
    nationalPensionEmployer?: number;
    healthInsuranceEmployer?: number;
    longTermCareEmployer?: number;
    employmentInsuranceEmployer?: number;
    workersCompEmployer?: number;
  }>;
}): Promise<PayrollSnapshotData> {
  return apiRequest<PayrollSnapshotData>('/payroll/snapshots', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function postPayrollSnapshotsConfirm(
  year: number,
  month: number,
): Promise<PayrollSnapshotData> {
  return apiRequest<PayrollSnapshotData>('/payroll/snapshots/confirm', {
    method: 'POST',
    body: JSON.stringify({ year, month }),
  });
}

export function postPayrollSnapshotsReopen(
  year: number,
  month: number,
): Promise<PayrollSnapshotData> {
  return apiRequest<PayrollSnapshotData>('/payroll/snapshots/reopen', {
    method: 'POST',
    body: JSON.stringify({ year, month }),
  });
}

export function getPayrollMonthStatus(
  year: number,
  month: number,
): Promise<PayrollMonthStatus> {
  return apiRequest<PayrollMonthStatus>(
    `/payroll/month-status?${monthQuery(year, month)}`,
  );
}

export function getPayrollExpenseJournal(
  year: number,
  month: number,
): Promise<PayrollExpenseJournalData> {
  return apiRequest<PayrollExpenseJournalData>(
    `/payroll/expense-journal?${monthQuery(year, month)}`,
  );
}

export function postPayrollExpenseJournalConfirm(
  year: number,
  month: number,
): Promise<PayrollExpenseJournalData> {
  return apiRequest<PayrollExpenseJournalData>('/payroll/expense-journal/confirm', {
    method: 'POST',
    body: JSON.stringify({ year, month }),
  });
}

export function getIssuedPayrollLedgers(): Promise<IssuedPayrollLedgerSummary[]> {
  return apiRequest<IssuedPayrollLedgerSummary[]>('/payroll/issued-ledgers');
}

export function getIssuedPayrollLedger(
  year: number,
  month: number,
): Promise<IssuedPayrollLedgerDetail> {
  return apiRequest<IssuedPayrollLedgerDetail>(
    `/payroll/issued-ledgers?${monthQuery(year, month)}`,
  );
}

export function postInsurancePreview(
  input: InsurancePreviewInput,
): Promise<InsurancePreviewData> {
  return apiRequest<InsurancePreviewData>('/payroll/insurance-preview', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** @deprecated use getPayrollSnapshots */
export function getPayrollMonthly(
  year: number,
  month: number,
): Promise<PayrollSnapshotData> {
  return getPayrollSnapshots(year, month);
}

/** @deprecated use putPayrollSnapshots */
export function putPayrollMonthly(
  input: Parameters<typeof putPayrollSnapshots>[0],
): Promise<PayrollSnapshotData> {
  return putPayrollSnapshots(input);
}

/** @deprecated use postPayrollSnapshotsConfirm */
export function postPayrollMonthlyConfirm(
  year: number,
  month: number,
): Promise<PayrollSnapshotData> {
  return postPayrollSnapshotsConfirm(year, month);
}

/** @deprecated use postPayrollSnapshotsReopen */
export function postPayrollMonthlyReopen(
  year: number,
  month: number,
): Promise<PayrollSnapshotData> {
  return postPayrollSnapshotsReopen(year, month);
}
