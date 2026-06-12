import { MonthReconciliationStatus, TransactionSourceType } from '@prisma/client';
import { classifyCardSettlementCandidate } from '../reconciliation/card-settlement/card-settlement.classifier';

export interface ReconciliationEvaluationInput {
  unpostedCandidateCount: number;
  allocationIncompleteCount: number;
  allocationMismatchCount: number;
  misclassifiedBankExpenseCount: number;
  strictMode: boolean;
}

export interface ReconciliationEvaluationResult {
  status: MonthReconciliationStatus;
  message: string | null;
  unpostedCandidateCount: number;
  allocationIncompleteCount: number;
  allocationMismatchCount: number;
  misclassifiedBankExpenseCount: number;
  strictMode: boolean;
  cardPayableBalance?: number;
}

function buildAttentionMessage(parts: string[]): string {
  return `카드값 납부 정리가 필요해요 (${parts.join(' · ')})`;
}

function buildBlockedMessage(parts: string[]): string {
  return `전문가 확인이 필요해요 (${parts.join(' · ')})`;
}

export function evaluateMonthReconciliation(
  input: ReconciliationEvaluationInput,
): ReconciliationEvaluationResult {
  const {
    unpostedCandidateCount,
    allocationIncompleteCount,
    allocationMismatchCount,
    misclassifiedBankExpenseCount,
    strictMode,
  } = input;

  const base = {
    unpostedCandidateCount,
    allocationIncompleteCount,
    allocationMismatchCount,
    misclassifiedBankExpenseCount,
    strictMode,
  };

  const needsAttention =
    unpostedCandidateCount > 0 ||
    allocationIncompleteCount > 0 ||
    allocationMismatchCount > 0 ||
    misclassifiedBankExpenseCount > 0;

  if (!needsAttention) {
    return {
      ...base,
      status: MonthReconciliationStatus.OK,
      message: null,
    };
  }

  const parts: string[] = [];
  if (unpostedCandidateCount > 0) {
    parts.push(`카드값 납부 확인 ${unpostedCandidateCount}건`);
  }
  if (allocationIncompleteCount > 0) {
    parts.push(`카드값 정리 미완료 ${allocationIncompleteCount}건`);
  }
  if (allocationMismatchCount > 0) {
    parts.push(`카드값 정리 금액 불일치 ${allocationMismatchCount}건`);
  }
  if (misclassifiedBankExpenseCount > 0) {
    parts.push(`통장 카드값이 비용으로 처리된 건 ${misclassifiedBankExpenseCount}건`);
  }

  const strictBlocked =
    strictMode &&
    (allocationMismatchCount > 0 || misclassifiedBankExpenseCount > 0);

  if (strictBlocked) {
    return {
      ...base,
      status: MonthReconciliationStatus.BLOCKED,
      message: buildBlockedMessage(parts),
    };
  }

  return {
    ...base,
    status: MonthReconciliationStatus.ATTENTION,
    message: buildAttentionMessage(parts),
  };
}

/** 레거시: BANK + ACCOUNTING_CONFIRMED + 카드대금 적요 + 비용성 전표 */
export function isLikelyMisclassifiedBankCardExpense(params: {
  sourceType: TransactionSourceType;
  merchantName: string;
  amount: number;
  hasExpenseDebitLine: boolean;
}): boolean {
  if (params.sourceType !== TransactionSourceType.BANK_CSV) {
    return false;
  }
  if (!params.hasExpenseDebitLine) {
    return false;
  }
  return classifyCardSettlementCandidate({
    sourceType: params.sourceType,
    merchantName: params.merchantName,
    amount: params.amount,
  }).isCandidate;
}
