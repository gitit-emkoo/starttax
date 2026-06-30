import { apiRequest } from '@/api/client';

export type PaymentStatementLine = {
  id: string;
  payeeName: string;
  businessRegistrationNumber: string | null;
  paymentDate: string;
  grossAmount: string;
  withholdingTax: string;
  sourceTransactionId: string | null;
};

export type PaymentStatementHometaxFieldLine = {
  code: string;
  label: string;
  value: string;
  hint?: string;
};

export type PaymentStatementHometaxPayeeBlock = {
  payeeName: string;
  businessRegistrationNumber: string | null;
  paymentDate: string;
  grossAmount: string;
  incomeTax: string;
  localTax: string;
  withholdingTax: string;
  fields: PaymentStatementHometaxFieldLine[];
};

export type PaymentStatementHometaxPayload = {
  form: 'SIMPLE_BUSINESS_INCOME';
  paymentYear: number;
  paymentMonth: number;
  filingYear: number;
  filingMonth: number;
  navPath: string;
  formSelection: string;
  totalPayment: string;
  withholdingTax: string;
  totalIncomeTax: string;
  totalLocalTax: string;
  payeeCount: number;
  setupLines: PaymentStatementHometaxFieldLine[];
  summaryLines: PaymentStatementHometaxFieldLine[];
  payeeBlocks: PaymentStatementHometaxPayeeBlock[];
  footnotes: string[];
  guideMessage: string;
};

export type EmployedIncomeHometaxEmployeeBlock = {
  payeeName: string;
  isRepresentative: boolean;
  monthCount: number;
  grossSalary: string;
  nonTaxableAmount: string;
  taxableSalary: string;
  withholdingTax: string;
  localTax: string;
  fields: PaymentStatementHometaxFieldLine[];
};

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
  employeeBlocks: EmployedIncomeHometaxEmployeeBlock[];
  summaryLines: PaymentStatementHometaxFieldLine[];
  footnotes: string[];
  guideMessage: string;
};

export type AnyPaymentStatementHometaxPayload =
  | PaymentStatementHometaxPayload
  | EmployedIncomeHometaxPayload;

export function isEmployedIncomeHometaxPayload(
  payload: AnyPaymentStatementHometaxPayload | null | undefined,
): payload is EmployedIncomeHometaxPayload {
  return payload?.form === 'EMPLOYED_INCOME';
}

export function isSimpleBusinessIncomeHometaxPayload(
  payload: AnyPaymentStatementHometaxPayload | null | undefined,
): payload is PaymentStatementHometaxPayload {
  return payload?.form === 'SIMPLE_BUSINESS_INCOME';
}

export type PaymentStatementFiling = {
  id: string;
  kind: string;
  paymentYear: number;
  paymentMonth: number;
  filingYear: number;
  filingMonth: number;
  paymentMonthLabel: string;
  totalPayment: string;
  withholdingTax: string;
  payeeCount: number;
  status: 'NOT_STARTED' | 'READY_TO_FILE' | 'FILED';
  hometaxPayload: AnyPaymentStatementHometaxPayload | null;
  preparedAt: string | null;
  filedAt: string | null;
  receiptNumber: string | null;
  lines: PaymentStatementLine[];
};

export type PaymentStatementCurrentData = {
  visible: boolean;
  calendarYear: number;
  calendarMonth: number;
  paymentYear: number;
  paymentMonth: number;
  paymentMonthLabel: string;
  filing: PaymentStatementFiling | null;
};

export type PaymentStatementPaymentMonthData = {
  paymentYear: number;
  paymentMonth: number;
  paymentMonthLabel: string;
  filingDueYear: number;
  filingDueMonth: number;
  lineCount: number;
  totalPayment: string;
  editable: boolean;
  filing: PaymentStatementFiling | null;
};

export function getPaymentStatementCurrent(): Promise<PaymentStatementCurrentData> {
  return apiRequest<PaymentStatementCurrentData>('/payment-statements/current');
}

export function getPaymentStatementForPaymentMonth(
  year: number,
  month: number,
): Promise<PaymentStatementPaymentMonthData> {
  return apiRequest<PaymentStatementPaymentMonthData>(
    `/payment-statements/payment-month?year=${year}&month=${month}`,
  );
}

export function postPaymentStatementLine(body: {
  paymentYear: number;
  paymentMonth: number;
  payeeName: string;
  businessRegistrationNumber?: string;
  paymentDate: string;
  grossAmount: number;
  sourceTransactionId?: string;
}): Promise<{ line: PaymentStatementLine; filing: PaymentStatementFiling }> {
  return apiRequest('/payment-statements/lines', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function postPaymentStatementPrepare(
  filingId: string,
): Promise<{ filing: PaymentStatementFiling }> {
  return apiRequest(`/payment-statements/${filingId}/prepare`, {
    method: 'POST',
  });
}

export function postPaymentStatementFiled(
  filingId: string,
  body?: { receiptNumber?: string },
): Promise<{ filing: PaymentStatementFiling; message: string }> {
  return apiRequest(`/payment-statements/${filingId}/filed`, {
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  });
}

export type EmployedIncomeEmployeeAggregate = {
  employeeId: string;
  payeeName: string;
  isRepresentative: boolean;
  monthCount: number;
  grossSalary: number;
  nonTaxableAmount: number;
  taxableSalary: number;
  withholdingTax: number;
  localTax: number;
};

export type EmployedIncomeAggregation = {
  taxYear: number;
  filedMonths: number[];
  missingMonths: number[];
  employees: EmployedIncomeEmployeeAggregate[];
  totals: {
    employeeCount: number;
    grossSalary: number;
    nonTaxableAmount: number;
    taxableSalary: number;
    withholdingTax: number;
    localTax: number;
  };
};

export type EmployedIncomePaymentStatementData = {
  taxYear: number;
  taxYearLabel: string;
  filingDueLabel: string;
  filedMonthCount: number;
  missingMonths: number[];
  hasData: boolean;
  aggregation: EmployedIncomeAggregation;
  filing: (PaymentStatementFiling & {
    taxYear?: number;
    taxYearLabel?: string;
    filingDueLabel?: string;
  }) | null;
  editable: boolean;
};

export function getEmployedIncomePaymentStatement(
  taxYear: number,
): Promise<EmployedIncomePaymentStatementData> {
  return apiRequest<EmployedIncomePaymentStatementData>(
    `/payment-statements/employed-income?taxYear=${taxYear}`,
  );
}

export function postEmployedIncomePaymentStatementPrepare(
  taxYear: number,
): Promise<{ filing: PaymentStatementFiling }> {
  return apiRequest(`/payment-statements/employed-income/${taxYear}/prepare`, {
    method: 'POST',
  });
}

export function postEmployedIncomePaymentStatementFiled(
  filingId: string,
  body?: { receiptNumber?: string },
): Promise<{ filing: PaymentStatementFiling; message: string }> {
  return apiRequest(`/payment-statements/employed-income/${filingId}/filed`, {
    method: 'POST',
    body: JSON.stringify(body ?? {}),
  });
}
