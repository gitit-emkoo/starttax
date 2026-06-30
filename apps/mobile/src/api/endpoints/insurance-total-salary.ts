import { apiRequest } from '@/api/client';

export type InsuranceTotalSalaryEdiFieldLine = {
  code: string;
  label: string;
  value: string;
  hint?: string;
};

export type InsuranceTotalSalaryEmployeeRow = {
  employeeId: string;
  payeeName: string;
  isRepresentative: boolean;
  monthCount: number;
  annualGrossSalary: number;
  isTerminated: boolean;
  hiredAt?: string | null;
  terminatedAt?: string | null;
  isMidYearResignation?: boolean;
};

export type InsuranceTotalSalaryAggregation = {
  fiscalYear: number;
  filedMonths: number[];
  missingMonths: number[];
  employees: InsuranceTotalSalaryEmployeeRow[];
  dailyWorkerTotal: number;
  under60HourTotal: number;
  totals: {
    employeeCount: number;
    totalSalary: number;
  };
};

export type InsuranceTotalSalaryEdiEmployeeBlock = {
  payeeName: string;
  isRepresentative: boolean;
  isTerminated: boolean;
  monthCount: number;
  annualGrossSalary: string;
  fields: InsuranceTotalSalaryEdiFieldLine[];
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
  employeeBlocks: InsuranceTotalSalaryEdiEmployeeBlock[];
  summaryLines: InsuranceTotalSalaryEdiFieldLine[];
  footnotes: string[];
  guideMessage: string;
};

export type InsuranceTotalSalaryFilingLine = {
  id: string;
  employeeId: string;
  payeeName: string;
  monthCount: number;
  annualGrossSalary: number;
  isTerminated: boolean;
};

export type InsuranceTotalSalaryFiling = {
  id: string;
  fiscalYear: number;
  fiscalYearLabel: string;
  filingDueLabel: string;
  filingYear: number;
  filingMonth: number;
  totalSalary: number;
  dailyWorkerTotal: number;
  under60HourTotal: number;
  employeeCount: number;
  status: 'NOT_STARTED' | 'READY_TO_FILE' | 'FILED';
  ediPayload: InsuranceTotalSalaryEdiPayload | null;
  preparedAt: string | null;
  filedAt: string | null;
  receiptNumber: string | null;
  lines: InsuranceTotalSalaryFilingLine[];
};

export type InsuranceTotalSalaryData = {
  fiscalYear: number;
  fiscalYearLabel: string;
  filingDueLabel: string;
  filedMonthCount: number;
  missingMonths: number[];
  hasPayrollData: boolean;
  hasEmployees: boolean;
  aggregation: InsuranceTotalSalaryAggregation;
  filing: InsuranceTotalSalaryFiling | null;
  editable: boolean;
};

export function isInsuranceTotalSalaryEdiPayload(
  payload: InsuranceTotalSalaryEdiPayload | null | undefined,
): payload is InsuranceTotalSalaryEdiPayload {
  return payload?.form === 'INSURANCE_TOTAL_SALARY';
}

export function getInsuranceTotalSalary(
  fiscalYear: number,
): Promise<InsuranceTotalSalaryData> {
  return apiRequest<InsuranceTotalSalaryData>(
    `/insurance-total-salary?year=${fiscalYear}`,
  );
}

export function postInsuranceTotalSalaryPrepare(
  fiscalYear: number,
): Promise<{ filing: InsuranceTotalSalaryFiling }> {
  return apiRequest(`/insurance-total-salary/${fiscalYear}/prepare`, {
    method: 'POST',
  });
}

export function postInsuranceTotalSalaryFiled(
  filingId: string,
  body?: { receiptNumber?: string },
): Promise<{ filing: InsuranceTotalSalaryFiling; message: string }> {
  return apiRequest(`/insurance-total-salary/${filingId}/filed`, {
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  });
}
