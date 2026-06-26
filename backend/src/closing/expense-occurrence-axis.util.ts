import {
  TransactionSourceType,
  TransactionStatus,
} from '@prisma/client';

export type ExpenseOccurrenceAxisCounts = {
  uploaded: boolean;
  pending: number;
  confirmed: number;
};

export type WaivableOccurrenceCounts = ExpenseOccurrenceAxisCounts & {
  waived: boolean;
};

export type BankOccurrenceCounts = {
  uploaded: boolean;
};

export type PayrollExpenseGate = {
  /** 해당 귀속월 원천세 filing 존재 (= 급여 흐름 해당) */
  applies: boolean;
  filingStatus: 'DRAFT' | 'READY' | 'FILED' | null;
  expenseStatus: 'DRAFT' | 'CONFIRMED' | null;
  /** 통장 업로드·급여 상계 허용 (할일 3 확정 또는 급여 해당 없음) */
  expenseReady: boolean;
};

export type ExpenseOccurrenceSummary = {
  card: ExpenseOccurrenceAxisCounts;
  cardSales: WaivableOccurrenceCounts;
  taxInvoice: WaivableOccurrenceCounts;
  cashReceiptPurchase: WaivableOccurrenceCounts;
  bank: BankOccurrenceCounts;
  cardAxisReady: boolean;
  cardSalesAxisReady: boolean;
  taxAxisReady: boolean;
  cashReceiptPurchaseAxisReady: boolean;
  bankAxisReady: boolean;
  payrollExpense: PayrollExpenseGate;
  bankUploadUnlocked: boolean;
  monthExpenseFlowReady: boolean;
};

export type MonthlyTaskWaiveFlags = {
  cardSalesWaived?: boolean;
  taxInvoiceWaived?: boolean;
  cashReceiptPurchaseWaived?: boolean;
};

const CARD_SOURCES = new Set<TransactionSourceType>([
  TransactionSourceType.CARD_CSV,
]);

const TAX_SOURCES = new Set<TransactionSourceType>([
  TransactionSourceType.TAX_INVOICE,
  TransactionSourceType.HOMETAX_EXCEL,
]);

const CARD_SALES_SOURCES = new Set<TransactionSourceType>([
  TransactionSourceType.HOMETAX_CARD_SALES,
]);

const CASH_RECEIPT_PURCHASE_SOURCES = new Set<TransactionSourceType>([
  TransactionSourceType.CASH_RECEIPT,
]);

const BANK_SOURCES = new Set<TransactionSourceType>([
  TransactionSourceType.BANK_CSV,
]);

const PENDING_STATUSES = new Set<TransactionStatus>([
  TransactionStatus.RAW,
  TransactionStatus.NEED_REVIEW,
  TransactionStatus.USER_CONFIRMED,
  TransactionStatus.ACCOUNTING_PROCESSING,
]);

function emptyAxis(): ExpenseOccurrenceAxisCounts {
  return { uploaded: false, pending: 0, confirmed: 0 };
}

function emptyWaivableAxis(waived = false): WaivableOccurrenceCounts {
  return { ...emptyAxis(), waived };
}

function emptyBankAxis(): BankOccurrenceCounts {
  return { uploaded: false };
}

function isAxisReady(axis: ExpenseOccurrenceAxisCounts): boolean {
  return axis.uploaded && axis.pending === 0 && axis.confirmed > 0;
}

function isWaivableAxisReady(axis: WaivableOccurrenceCounts): boolean {
  return axis.waived || isAxisReady(axis);
}

const PAYROLL_EXPENSE_READY_DEFAULT: PayrollExpenseGate = {
  applies: false,
  filingStatus: null,
  expenseStatus: null,
  expenseReady: true,
};

export function buildExpenseOccurrenceSummary(
  rows: Array<{ sourceType: TransactionSourceType; status: TransactionStatus }>,
  waives: MonthlyTaskWaiveFlags = {},
): ExpenseOccurrenceSummary {
  const card = emptyAxis();
  const cardSales = emptyWaivableAxis(waives.cardSalesWaived === true);
  const taxInvoice = emptyWaivableAxis(waives.taxInvoiceWaived === true);
  const cashReceiptPurchase = emptyWaivableAxis(
    waives.cashReceiptPurchaseWaived === true,
  );
  const bank = emptyBankAxis();

  for (const row of rows) {
    if (BANK_SOURCES.has(row.sourceType)) {
      bank.uploaded = true;
      continue;
    }

    if (CARD_SALES_SOURCES.has(row.sourceType)) {
      cardSales.uploaded = true;
      if (row.status === TransactionStatus.ACCOUNTING_CONFIRMED) {
        cardSales.confirmed += 1;
      } else if (PENDING_STATUSES.has(row.status)) {
        cardSales.pending += 1;
      }
      continue;
    }

    if (CASH_RECEIPT_PURCHASE_SOURCES.has(row.sourceType)) {
      cashReceiptPurchase.uploaded = true;
      if (row.status === TransactionStatus.ACCOUNTING_CONFIRMED) {
        cashReceiptPurchase.confirmed += 1;
      } else if (PENDING_STATUSES.has(row.status)) {
        cashReceiptPurchase.pending += 1;
      }
      continue;
    }

    const target = CARD_SOURCES.has(row.sourceType)
      ? card
      : TAX_SOURCES.has(row.sourceType)
        ? taxInvoice
        : null;
    if (!target) continue;

    target.uploaded = true;
    if (row.status === TransactionStatus.ACCOUNTING_CONFIRMED) {
      target.confirmed += 1;
    } else if (PENDING_STATUSES.has(row.status)) {
      target.pending += 1;
    }
  }

  const cardAxisReady = isAxisReady(card);
  const cardSalesAxisReady = isWaivableAxisReady(cardSales);
  const taxAxisReady = isWaivableAxisReady(taxInvoice);
  const cashReceiptPurchaseAxisReady = isWaivableAxisReady(cashReceiptPurchase);
  const bankAxisReady = bank.uploaded;
  const monthExpenseFlowReady =
    cardAxisReady && taxAxisReady && bankAxisReady;

  return {
    card,
    cardSales,
    taxInvoice,
    cashReceiptPurchase,
    bank,
    cardAxisReady,
    cardSalesAxisReady,
    taxAxisReady,
    cashReceiptPurchaseAxisReady,
    bankAxisReady,
    payrollExpense: PAYROLL_EXPENSE_READY_DEFAULT,
    bankUploadUnlocked: cardAxisReady && taxAxisReady,
    monthExpenseFlowReady,
  };
}

export function applyPayrollExpenseGate(
  summary: ExpenseOccurrenceSummary,
  input: {
    hasFiling: boolean;
    filingStatus: 'DRAFT' | 'READY' | 'FILED' | null;
    expenseStatus: 'DRAFT' | 'CONFIRMED' | null;
  },
): ExpenseOccurrenceSummary {
  // FILED된 달만 급여 발생전표 확정을 통장 게이트에 요구 (READY/DRAFT는 카드·세금만)
  const applies = input.filingStatus === 'FILED';
  const expenseReady =
    !applies || input.expenseStatus === 'CONFIRMED';

  const payrollExpense: PayrollExpenseGate = {
    applies,
    filingStatus: input.filingStatus,
    expenseStatus: input.expenseStatus,
    expenseReady,
  };

  return {
    ...summary,
    payrollExpense,
    bankUploadUnlocked:
      summary.cardAxisReady && summary.taxAxisReady && expenseReady,
  };
}
