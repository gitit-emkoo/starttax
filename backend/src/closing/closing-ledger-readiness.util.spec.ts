import { MonthClosingReadinessStatus } from '@prisma/client';
import {
  buildLedgerReadinessReasons,
  resolveLedgerReadinessStatus,
} from './closing-ledger-readiness.util';

const accountingClosable = {
  readinessStatus: MonthClosingReadinessStatus.CLOSABLE,
  canCloseMonth: true,
  reasons: [],
  checks: {},
  transactionCounts: {
    raw: 0,
    needReview: 0,
    userConfirmed: 0,
    accountingProcessing: 0,
    accountingConfirmed: 1,
    totalInMonth: 1,
  },
  journalCounts: {
    posted: 1,
    draft: 0,
    imbalanced: 0,
    missingSubAccount: 0,
  },
};

const emptySettlement = {
  unpostedCardSettlementCount: 0,
  unpostedApPaymentCount: 0,
  unpostedPrepaidCount: 0,
  unpostedArCollectionCount: 0,
  unpostedAdvanceReceivedCount: 0,
  misclassifiedBankExpenseCount: 0,
  allocationIncompleteCount: 0,
  allocationMismatchCount: 0,
};

const completeExpenseFlow = {
  card: { uploaded: true, pending: 0, confirmed: 1 },
  cardSales: { uploaded: false, pending: 0, confirmed: 0, waived: true },
  taxInvoicePurchase: { uploaded: true, pending: 0, confirmed: 1, waived: false },
  taxInvoiceSales: { uploaded: true, pending: 0, confirmed: 1, waived: false },
  cashReceiptPurchase: { uploaded: false, pending: 0, confirmed: 0, waived: true },
  bank: { uploaded: true },
  cardAxisReady: true,
  cardSalesAxisReady: true,
  taxAxisReady: true,
  cashReceiptPurchaseAxisReady: true,
  bankAxisReady: true,
  payrollExpense: {
    applies: false,
    filingStatus: null,
    expenseStatus: null,
    expenseReady: true,
  },
  bankUploadUnlocked: true,
  monthExpenseFlowReady: true,
};

const emptyExpenseFlow = {
  card: { uploaded: false, pending: 0, confirmed: 0 },
  cardSales: { uploaded: false, pending: 0, confirmed: 0, waived: false },
  taxInvoicePurchase: { uploaded: false, pending: 0, confirmed: 0, waived: false },
  taxInvoiceSales: { uploaded: false, pending: 0, confirmed: 0, waived: false },
  cashReceiptPurchase: { uploaded: false, pending: 0, confirmed: 0, waived: false },
  bank: { uploaded: false },
  cardAxisReady: false,
  cardSalesAxisReady: false,
  taxAxisReady: false,
  cashReceiptPurchaseAxisReady: false,
  bankAxisReady: false,
  payrollExpense: {
    applies: false,
    filingStatus: null,
    expenseStatus: null,
    expenseReady: true,
  },
  bankUploadUnlocked: false,
  monthExpenseFlowReady: false,
};

describe('resolveLedgerReadinessStatus', () => {
  it('회계 CLOSABLE + 상계 후보 없음 + 월 흐름 완료 → CLOSABLE', () => {
    expect(
      resolveLedgerReadinessStatus({
        accounting: accountingClosable,
        settlement: emptySettlement,
        reconciliationBlocked: false,
        expenseOccurrence: completeExpenseFlow,
      }),
    ).toBe(MonthClosingReadinessStatus.CLOSABLE);
  });

  it('거래 없음(업로드 미완) → NEED_ACTION', () => {
    expect(
      resolveLedgerReadinessStatus({
        accounting: {
          ...accountingClosable,
          transactionCounts: {
            raw: 0,
            needReview: 0,
            userConfirmed: 0,
            accountingProcessing: 0,
            accountingConfirmed: 0,
            totalInMonth: 0,
          },
        },
        settlement: emptySettlement,
        reconciliationBlocked: false,
        expenseOccurrence: emptyExpenseFlow,
      }),
    ).toBe(MonthClosingReadinessStatus.NEED_ACTION);
  });

  it('회계 CLOSABLE + 선수금 후보 → NEED_ACTION', () => {
    expect(
      resolveLedgerReadinessStatus({
        accounting: accountingClosable,
        settlement: {
          ...emptySettlement,
          unpostedAdvanceReceivedCount: 1,
        },
        reconciliationBlocked: false,
        expenseOccurrence: completeExpenseFlow,
      }),
    ).toBe(MonthClosingReadinessStatus.NEED_ACTION);
  });

  it('회계 NEED_REVIEW → NEED_ACTION', () => {
    expect(
      resolveLedgerReadinessStatus({
        accounting: {
          ...accountingClosable,
          readinessStatus: MonthClosingReadinessStatus.NEED_ACTION,
        },
        settlement: emptySettlement,
        reconciliationBlocked: false,
        expenseOccurrence: completeExpenseFlow,
      }),
    ).toBe(MonthClosingReadinessStatus.NEED_ACTION);
  });
});

describe('buildLedgerReadinessReasons', () => {
  it('업로드 미완 사유를 reasons에 포함', () => {
    const reasons = buildLedgerReadinessReasons({
      accounting: accountingClosable,
      settlement: emptySettlement,
      reconciliationBlocked: false,
      expenseOccurrence: emptyExpenseFlow,
    });
    expect(reasons.some((r) => r.message.includes('법인카드 사용내역 업로드'))).toBe(
      true,
    );
  });

  it('상계 대기 사유를 reasons에 포함', () => {
    const reasons = buildLedgerReadinessReasons({
      accounting: accountingClosable,
      settlement: {
        ...emptySettlement,
        unpostedArCollectionCount: 2,
      },
      reconciliationBlocked: false,
      expenseOccurrence: completeExpenseFlow,
    });
    expect(reasons.some((r) => r.message.includes('매출대금 수금'))).toBe(true);
  });
});
