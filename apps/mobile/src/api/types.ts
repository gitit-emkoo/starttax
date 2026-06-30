export interface ApiErrorBody {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  meta?: Record<string, unknown>;
  message?: string | null;
  error?: ApiErrorBody;
}

export type TransactionStatus =
  | 'RAW'
  | 'NEED_REVIEW'
  | 'USER_CONFIRMED'
  | 'ACCOUNTING_PROCESSING'
  | 'ACCOUNTING_CONFIRMED'
  | 'FILED_CONNECTED'
  | 'CLOSING_CONNECTED';

export type VatStatus = 'DEDUCTIBLE' | 'NON_DEDUCTIBLE' | 'EXEMPT' | 'ZERO_RATED';

export type UploadType =
  | 'CARD_CSV'
  | 'BANK_CSV'
  | 'HOMETAX_EXCEL'
  | 'HOMETAX_CARD_SALES'
  | 'TAX_INVOICE'
  | 'CASH_RECEIPT';

export type ParserJobStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'COMPLETED_WITH_ERRORS'
  | 'FAILED'
  | 'DUPLICATE_CANDIDATE';

export type ReviewAnswerValue =
  | 'OFFICE_SUPPLIES'
  | 'OFFICE_EQUIPMENT'
  | 'EMPLOYEE_SNACK'
  | 'CLIENT_GIFT'
  | 'EMPLOYEE_MEAL'
  | 'TEAM_DINNER'
  | 'CLIENT_MEETING'
  | 'LIGHT_COMMERCIAL_VEHICLE'
  | 'GENERAL_PASSENGER_CAR'
  | 'PERSONAL_USE'
  | 'UNKNOWN'
  | 'PURPOSE_MEAL_SNACK'
  | 'PURPOSE_AD_MARKETING'
  | 'PURPOSE_TRAVEL_TRANSPORT'
  | 'PURPOSE_PARKING_TOLL'
  | 'PURPOSE_OFFICE_SUPPLIES'
  | 'PURPOSE_SERVICE_FEE'
  | 'PURPOSE_RENT_OFFICE'
  | 'AR_DIRECT_OPERATING_SALES'
  | 'AR_OTHER_NON_CLOSING';

export type ReviewBadgeKind =
  | 'NEEDS_CONFIRMATION'
  | 'ACCOUNTING_PENDING'
  | 'ACCOUNTING_COMPLETED';

export type MonthClosingReadinessStatus =
  | 'CLOSABLE'
  | 'NEED_ACTION'
  | 'BLOCKED';

export interface ClosingReadinessReason {
  code: string;
  count: number;
  message: string;
}

export type MonthDisplayStatus = MonthClosingReadinessStatus | 'MONTH_CLOSED';

export interface ClosingMonthlySummaryData {
  monthKey: string;
  year?: number;
  month?: number;
  readinessStatus: MonthClosingReadinessStatus;
  displayStatus?: MonthDisplayStatus;
  isMonthClosed?: boolean;
  canCloseMonth: boolean;
  canShowCloseButton?: boolean;
  /** 홈 할 일 하단 마감 버튼 (장부 준비 완료 시) */
  canShowHomeCloseButton?: boolean;
  monthPeriodEnded?: boolean;
  monthCloseCalendarMessage?: string;
  reasons?: ClosingReadinessReason[];
  transactionCounts: {
    raw: number;
    needReview: number;
    userConfirmed: number;
    accountingProcessing: number;
    accountingConfirmed: number;
    totalInMonth: number;
  };
  journalCounts: {
    posted: number;
    draft: number;
    imbalanced: number;
    missingSubAccount: number;
  };
  amountSummary: {
    expenseTotal: number;
    vatInputTotal: number;
    salesTotal?: number;
    vatOutputTotal?: number;
    purchaseTotal?: number;
    journalDebitTotal: number;
    journalCreditTotal: number;
  };
  evaluatedAt: string | null;
  closedAt: string | null;
  /** docs/22 — 비용 발생 축 잠금 */
  expenseOccurrence?: {
    card: { uploaded: boolean; pending: number; confirmed: number };
    cardSales: {
      uploaded: boolean;
      pending: number;
      confirmed: number;
      waived: boolean;
    };
    taxInvoicePurchase: {
      uploaded: boolean;
      pending: number;
      confirmed: number;
      waived: boolean;
    };
    taxInvoiceSales: {
      uploaded: boolean;
      pending: number;
      confirmed: number;
      waived: boolean;
    };
    cashReceiptPurchase: {
      uploaded: boolean;
      pending: number;
      confirmed: number;
      waived: boolean;
    };
    bank: { uploaded: boolean };
    cardAxisReady: boolean;
    cardSalesAxisReady: boolean;
    taxAxisReady: boolean;
    cashReceiptPurchaseAxisReady: boolean;
    bankAxisReady: boolean;
    payrollExpense: {
      applies: boolean;
      filingStatus: 'DRAFT' | 'READY' | 'FILED' | null;
      expenseStatus: 'DRAFT' | 'CONFIRMED' | null;
      expenseReady: boolean;
    };
    bankUploadUnlocked: boolean;
    monthExpenseFlowReady: boolean;
  };
  reconciliation?: {
    status: 'OK' | 'ATTENTION' | 'BLOCKED';
    message: string | null;
    strictMode: boolean;
    unpostedCandidateCount: number;
    allocationIncompleteCount: number;
    allocationMismatchCount: number;
    misclassifiedBankExpenseCount: number;
    cardPayableBalance: number;
    cardPayableByCard: Array<{
      paymentCardId: string;
      issuerName: string;
      subAccountTitle: string;
      balance: number;
    }>;
    apPayableBalance?: number;
    apPayableByVendor?: Array<{
      vendorId: string;
      tradeName: string;
      businessNumber: string;
      subAccountTitle: string;
      balance: number;
    }>;
    unpostedApCandidateCount?: number;
    unpostedApPaymentCandidateCount?: number;
    unpostedPrepaidCandidateCount?: number;
    arReceivableBalance?: number;
    arReceivableByVendor?: Array<{
      vendorId: string;
      tradeName: string;
      businessNumber: string;
      subAccountTitle: string;
      balance: number;
    }>;
    unpostedArCandidateCount?: number;
    unpostedArCollectionCandidateCount?: number;
    unpostedAdvanceReceivedCandidateCount?: number;
  };
}

export interface ExpenseAccountRow {
  accountTitle: string;
  displayName: string;
  amount: number;
  lineCount: number;
  subAccounts: {
    subAccountTitle: string | null;
    displayName: string;
    amount: number;
    lineCount: number;
  }[];
}

export interface ClosingExpenseByAccountData {
  monthKey: string;
  year?: number;
  month?: number;
  expenseTotal: number;
  vatInputTotal: number;
  accounts: ExpenseAccountRow[];
}

export interface ClosingExpenseAccountDetailData {
  monthKey: string;
  year?: number;
  month?: number;
  expenseTotal: number;
  vatInputTotal: number;
  account: ExpenseAccountRow | null;
}

export interface ClosingSalesByAccountData {
  monthKey: string;
  year?: number;
  month?: number;
  salesTotal: number;
  vatOutputTotal: number;
  accounts: ExpenseAccountRow[];
}

export interface ClosingSalesAccountDetailData {
  monthKey: string;
  year?: number;
  month?: number;
  salesTotal: number;
  vatOutputTotal: number;
  account: ExpenseAccountRow | null;
}

export interface ClosingAccountTotalsData {
  monthKey: string;
  lines: {
    accountTitle: string;
    subAccountTitle: string | null;
    debitSum: number;
    creditSum: number;
    netDebit: number;
    lineCount: number;
  }[];
  totals: {
    debitSum: number;
    creditSum: number;
    balanced: boolean;
  };
}

export interface ClosingMonthCloseData {
  monthKey: string;
  closedAt: string;
  alreadyClosed: boolean;
}

export interface ClosingMonthReopenData {
  monthKey: string;
  reopenedAt: string | null;
  alreadyOpen: boolean;
  readinessStatus?: MonthClosingReadinessStatus;
}

export interface ClosingReadinessData {
  monthKey: string;
  readinessStatus: MonthClosingReadinessStatus;
  canCloseMonth: boolean;
  reasons: ClosingReadinessReason[];
  checks?: Record<string, boolean>;
  transactionCounts?: ClosingMonthlySummaryData['transactionCounts'];
  journalCounts?: ClosingMonthlySummaryData['journalCounts'];
  evaluatedAt?: string | null;
}

export type GreyQuestionType =
  | 'MARKET_PURCHASE'
  | 'MEAL_EXPENSE'
  | 'VEHICLE_EXPENSE'
  | 'RETAIL_AMBIGUOUS'
  | 'INTENT_PURPOSE'
  | 'AR_SALES_SCOPE';

export interface BootstrapResult {
  userId: string;
  authUserId: string;
  email: string;
  name: string | null;
  created: boolean;
}

export interface CompanyMe {
  companyId: string;
  companyName: string;
  businessNumber: string | null;
  closingStatus: string;
  industryCode: string | null;
}

export interface UploadResult {
  uploadId: string;
  jobId: string;
}

export interface ParserJobStatusData {
  jobId: string;
  uploadId: string;
  status: ParserJobStatus;
  attemptNumber: number;
  parsedRows: number | null;
  failedRows: number | null;
  duplicateUploadCandidate: boolean;
  duplicateOfUploadId: string | null;
  uploadStatus: string;
  duplicateResolved: boolean;
  errorCode: string | null;
  errorDetails: Record<string, unknown>;
  parserAudit: Record<string, unknown>;
  previousAttempts: unknown[];
  completedAt: string | null;
  createdAt: string;
}

export interface ReviewListItem {
  id: string;
  transactionDate: string;
  merchantName: string | null;
  amount: string;
  status: TransactionStatus;
  sourceType: string;
  accountTitle: string | null;
  subAccountTitle: string | null;
  vatStatus: VatStatus | null;
  accountLine: string | null;
  classificationVatStatus: VatStatus | null;
  hasReviewQuestions: boolean;
  pendingQuestionCount: number;
  duplicateUploadCandidate: boolean;
  uploadFileName: string | null;
  reviewBadge: ReviewBadgeKind;
}

export interface ReviewListData {
  items: ReviewListItem[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    needsConfirmationCount: number;
    accountingPendingCount: number;
    accountingProcessingCount?: number;
    accountingCompletedCount: number;
    year?: number;
    month?: number;
    monthKey?: string;
  };
}

export interface ReviewQuestion {
  id: string;
  questionType: GreyQuestionType;
  promptText: string;
  status: string;
  answer: { answerValue: ReviewAnswerValue } | null;
}

export interface TransactionDetailData {
  transaction: {
    id: string;
    corporationId: string;
    transactionDate: string;
    merchantName: string | null;
    amount: string;
    vatAmount: string | null;
    sourceType: string;
    processingKind?: string;
    status: TransactionStatus;
    vendorId?: string | null;
    vendor?: {
      id: string;
      businessNumber: string;
      tradeName: string;
    } | null;
    reviewBadge: ReviewBadgeKind;
    rawPayload: unknown;
    accountLine: string | null;
    classificationVatStatus: VatStatus | null;
    accountTitle: string | null;
    subAccountTitle: string | null;
    vatStatus: VatStatus | null;
    sourceFileId: string | null;
    uploadedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  classificationAudits: unknown[];
  reviewQuestions: ReviewQuestion[];
  memos: { id: string; body: string; updatedAt: string }[];
  attachments: {
    id: string;
    originalFileName: string;
    mimeType: string;
    attachmentType: string;
    createdAt: string;
  }[];
  editHistory: unknown[];
  parserSource: unknown;
  arClosingNotice?: string | null;
  flags: {
    duplicateUploadCandidate: boolean;
    hasParserFailedRows: boolean;
    editable: boolean;
    memoRequired: boolean;
    memoMinLength: number;
    canConfirmAccounting: boolean;
    needsVendorBusinessNumber?: boolean;
  };
}

export interface ReviewPatchBody {
  accountTitle?: string;
  vatStatus?: VatStatus;
  memo?: string;
  businessNumber?: string;
  answers?: { questionId: string; answerValue: ReviewAnswerValue }[];
  action?: 'CONFIRM_CLASSIFICATION' | 'CONFIRM_ACCOUNTING';
}

export interface ConfirmAccountingPatchResult {
  transaction: { status: TransactionStatus };
  confirmClassification?: boolean;
  confirmAccounting?: boolean;
  journalEntryId?: string | null;
  idempotent?: boolean;
}

export interface ConfirmAccountingResult {
  transactionStatus: TransactionStatus;
  journalEntryId: string | null;
  idempotent: boolean;
}
