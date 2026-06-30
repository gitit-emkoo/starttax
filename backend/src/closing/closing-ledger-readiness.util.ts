import { MonthClosingReadinessStatus } from '@prisma/client';
import {
  ClosingReadinessRule,
  type ReadinessReason,
} from './closing-readiness.codes';
import type { ReadinessEvaluationResult } from './closing-readiness.evaluator';
import type { ExpenseOccurrenceSummary } from './expense-occurrence-axis.util';

export interface SettlementPendingCounts {
  unpostedCardSettlementCount: number;
  unpostedApPaymentCount: number;
  unpostedPrepaidCount: number;
  unpostedArCollectionCount: number;
  unpostedAdvanceReceivedCount: number;
  misclassifiedBankExpenseCount: number;
  allocationIncompleteCount: number;
  allocationMismatchCount: number;
}

export interface LedgerReadinessInput {
  accounting: ReadinessEvaluationResult;
  settlement: SettlementPendingCounts;
  reconciliationBlocked: boolean;
  expenseOccurrence: ExpenseOccurrenceSummary;
}

function expenseFlowPendingReasons(
  expense: ExpenseOccurrenceSummary,
): ReadinessReason[] {
  const reasons: ReadinessReason[] = [];

  if (!expense.cardAxisReady) {
    reasons.push({
      code: ClosingReadinessRule.CARD_AXIS_INCOMPLETE,
      count: 1,
      message: expense.card.uploaded
        ? '법인카드 내역 회계확정이 남아 있습니다'
        : '법인카드 사용내역 업로드가 필요합니다',
    });
  }
  if (!expense.taxAxisReady) {
    const purchase = expense.taxInvoicePurchase;
    const sales = expense.taxInvoiceSales;
    const purchaseDone = purchase.waived || purchase.uploaded;
    const salesDone = sales.waived || sales.uploaded;
    let message = '세금계산서 매입·매출 업로드가 필요합니다';
    if (purchaseDone && !salesDone) {
      message = '매출 세금계산서 업로드 또는 「매출 없음」이 필요합니다';
    } else if (!purchaseDone && salesDone) {
      message = '매입 세금계산서 업로드 또는 「매입 없음」이 필요합니다';
    } else if (purchase.uploaded || sales.uploaded) {
      message = '세금계산서 회계확정이 남아 있습니다';
    }
    reasons.push({
      code: ClosingReadinessRule.TAX_INVOICE_AXIS_INCOMPLETE,
      count: 1,
      message,
    });
  }
  if (!expense.bankAxisReady) {
    reasons.push({
      code: ClosingReadinessRule.BANK_UPLOAD_INCOMPLETE,
      count: 1,
      message: '통장 내역 업로드가 필요합니다',
    });
  }

  return reasons;
}

function settlementPendingReasons(
  settlement: SettlementPendingCounts,
): ReadinessReason[] {
  const reasons: ReadinessReason[] = [];

  if (settlement.unpostedCardSettlementCount > 0) {
    reasons.push({
      code: ClosingReadinessRule.UNPOSTED_CARD_SETTLEMENT,
      count: settlement.unpostedCardSettlementCount,
      message: `카드값 납부 확인 ${settlement.unpostedCardSettlementCount}건`,
    });
  }
  if (settlement.unpostedApPaymentCount > 0) {
    reasons.push({
      code: ClosingReadinessRule.UNPOSTED_AP_PAYMENT,
      count: settlement.unpostedApPaymentCount,
      message: `미지급금 지급 확인 ${settlement.unpostedApPaymentCount}건`,
    });
  }
  if (settlement.unpostedPrepaidCount > 0) {
    reasons.push({
      code: ClosingReadinessRule.UNPOSTED_PREPAID,
      count: settlement.unpostedPrepaidCount,
      message: `선지급 확인 ${settlement.unpostedPrepaidCount}건`,
    });
  }
  if (settlement.unpostedArCollectionCount > 0) {
    reasons.push({
      code: ClosingReadinessRule.UNPOSTED_AR_COLLECTION,
      count: settlement.unpostedArCollectionCount,
      message: `매출대금 수금 확인 ${settlement.unpostedArCollectionCount}건`,
    });
  }
  if (settlement.unpostedAdvanceReceivedCount > 0) {
    reasons.push({
      code: ClosingReadinessRule.UNPOSTED_ADVANCE_RECEIVED,
      count: settlement.unpostedAdvanceReceivedCount,
      message: `선수금 확인 ${settlement.unpostedAdvanceReceivedCount}건`,
    });
  }
  if (settlement.misclassifiedBankExpenseCount > 0) {
    reasons.push({
      code: ClosingReadinessRule.MISCLASSIFIED_BANK_EXPENSE,
      count: settlement.misclassifiedBankExpenseCount,
      message: `통장 카드값 비용 오처리 ${settlement.misclassifiedBankExpenseCount}건`,
    });
  }
  if (settlement.allocationIncompleteCount > 0) {
    reasons.push({
      code: ClosingReadinessRule.CARD_ALLOCATION_INCOMPLETE,
      count: settlement.allocationIncompleteCount,
      message: `카드값 정리 미완료 ${settlement.allocationIncompleteCount}건`,
    });
  }
  if (settlement.allocationMismatchCount > 0) {
    reasons.push({
      code: ClosingReadinessRule.CARD_ALLOCATION_MISMATCH,
      count: settlement.allocationMismatchCount,
      message: `카드값 정리 금액 불일치 ${settlement.allocationMismatchCount}건`,
    });
  }

  return reasons;
}

export function hasSettlementPending(settlement: SettlementPendingCounts): boolean {
  return (
    settlement.unpostedCardSettlementCount > 0 ||
    settlement.unpostedApPaymentCount > 0 ||
    settlement.unpostedPrepaidCount > 0 ||
    settlement.unpostedArCollectionCount > 0 ||
    settlement.unpostedAdvanceReceivedCount > 0 ||
    settlement.misclassifiedBankExpenseCount > 0 ||
    settlement.allocationIncompleteCount > 0 ||
    settlement.allocationMismatchCount > 0
  );
}

/** 회계 확정 + 장부 배너(상계) 처리까지 반영한 표시용 readiness */
export function resolveLedgerReadinessStatus(
  input: LedgerReadinessInput,
): MonthClosingReadinessStatus {
  if (input.reconciliationBlocked) {
    return MonthClosingReadinessStatus.BLOCKED;
  }
  if (input.accounting.readinessStatus === MonthClosingReadinessStatus.BLOCKED) {
    return MonthClosingReadinessStatus.BLOCKED;
  }
  if (
    input.accounting.readinessStatus === MonthClosingReadinessStatus.NEED_ACTION ||
    hasSettlementPending(input.settlement) ||
    !input.expenseOccurrence.monthExpenseFlowReady
  ) {
    return MonthClosingReadinessStatus.NEED_ACTION;
  }
  return MonthClosingReadinessStatus.CLOSABLE;
}

export function buildLedgerReadinessReasons(
  input: LedgerReadinessInput,
): ReadinessReason[] {
  const flowReasons = expenseFlowPendingReasons(input.expenseOccurrence);
  const settlementReasons = settlementPendingReasons(input.settlement);
  return [...flowReasons, ...input.accounting.reasons, ...settlementReasons].slice(
    0,
    6,
  );
}
