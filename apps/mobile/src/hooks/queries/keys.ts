export const queryKeys = {
  companyMe: ['company', 'me'] as const,
  salesReviewList: (params: { year: number; month: number }) =>
    ['transactions', 'sales-review', params.year, params.month] as const,
  reviewList: (params: {
    year: number;
    month: number;
    accountTitle?: string;
    subAccountTitle?: string;
  }) =>
    [
      'transactions',
      'review',
      params.year,
      params.month,
      params.accountTitle ?? null,
      params.subAccountTitle ?? null,
    ] as const,
  transactionDetail: (id: string) => ['transactions', 'detail', id] as const,
  parserJob: (jobId: string) => ['uploads', 'job', jobId] as const,
  closingSummary: (year: number, month: number) =>
    ['closing', 'summary', year, month] as const,
  closingAccountTotals: (year: number, month: number) =>
    ['closing', 'account-totals', year, month] as const,
  closingExpense: (year: number, month: number) =>
    ['closing', 'expense-by-account', year, month] as const,
  closingSales: (year: number, month: number) =>
    ['closing', 'sales-by-account', year, month] as const,
  closingSalesAccount: (
    year: number,
    month: number,
    accountTitle: string,
  ) => ['closing', 'sales-account', year, month, accountTitle] as const,
  salesReviewListFiltered: (params: {
    year: number;
    month: number;
    accountTitle?: string;
    subAccountTitle?: string;
  }) =>
    [
      'transactions',
      'sales-review',
      params.year,
      params.month,
      params.accountTitle ?? null,
      params.subAccountTitle ?? null,
    ] as const,
  closingExpenseAccount: (
    year: number,
    month: number,
    accountTitle: string,
  ) => ['closing', 'expense-account', year, month, accountTitle] as const,
  cardSettlementCandidates: (year: number, month: number) =>
    ['reconciliation', 'candidates', year, month] as const,
  cardPayableBalance: () => ['reconciliation', 'card-payable-balance'] as const,
  apPaymentCandidates: (year: number, month: number) =>
    ['reconciliation', 'ap-candidates', year, month] as const,
  apPayableBalance: () => ['reconciliation', 'ap-payable-balance'] as const,
  arCollectionCandidates: (year: number, month: number) =>
    ['reconciliation', 'ar-candidates', year, month] as const,
  arReceivableBalance: () => ['reconciliation', 'ar-receivable-balance'] as const,
  arAdvanceReceivedBalance: () =>
    ['reconciliation', 'ar-advance-received-balance'] as const,
  misclassifiedBankExpenses: (year?: number, month?: number) =>
    ['reconciliation', 'misclassified', year ?? null, month ?? null] as const,
  paymentSetup: (corporationId: string | null) =>
    ['payment-setup', corporationId] as const,
  employees: () => ['employees'] as const,
  payrollSetupStatus: () => ['payroll', 'setup-status'] as const,
  payrollSnapshots: (year: number, month: number) =>
    ['payroll', 'snapshots', year, month] as const,
  payrollMonthly: (year: number, month: number) =>
    ['payroll', 'snapshots', year, month] as const,
  payrollMonthStatus: (year: number, month: number) =>
    ['payroll', 'month-status', year, month] as const,
  payrollExpenseJournal: (year: number, month: number) =>
    ['payroll', 'expense-journal', year, month] as const,
  issuedPayrollLedgers: () => ['payroll', 'issued-ledgers'] as const,
  issuedPayrollLedger: (year: number, month: number) =>
    ['payroll', 'issued-ledgers', year, month] as const,
  withholdingTax: (year: number, month: number) =>
    ['withholding-tax', year, month] as const,
  vatFilingCurrent: () => ['vat', 'filings', 'current'] as const,
  vatFilingSummary: (filingId: string) =>
    ['vat', 'filings', filingId, 'summary'] as const,
  paymentStatementCurrent: () =>
    ['payment-statements', 'current'] as const,
  paymentStatementPaymentMonth: (year: number, month: number) =>
    ['payment-statements', 'payment-month', year, month] as const,
  employedIncomePaymentStatement: (taxYear: number) =>
    ['payment-statements', 'employed-income', taxYear] as const,
  insuranceTotalSalary: (fiscalYear: number) =>
    ['insurance-total-salary', fiscalYear] as const,
};
