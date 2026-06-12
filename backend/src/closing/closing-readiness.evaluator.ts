import {
  JournalEntryStatus,
  JournalLineSide,
  MonthClosingReadinessStatus,
  ReviewQuestionStatus,
  TransactionStatus,
} from '@prisma/client';
import {
  isMemoBodyValid,
  isReviewMemoRequired,
  type ReviewMemoContext,
} from '../transactions/review/review-memo.policy';
import {
  ClosingReadinessRule,
  type ClosingReadinessRuleCode,
  type ReadinessReason,
} from './closing-readiness.codes';

const INPUT_VAT_ACCOUNT = '부가세대급금';
const COUNTER_ACCOUNTS = new Set([
  '카드미지급금',
  '보통예금',
  '가수금',
  '부가세예수금',
]);

export interface MonthTransactionRow {
  id: string;
  status: TransactionStatus;
  amount: number;
  accountTitle: string | null;
  suggestedAccountTitle: string | null;
  reviewQuestions: {
    questionType: import('@prisma/client').GreyQuestionType;
    status: ReviewQuestionStatus;
  }[];
  memoBody: string | null;
}

export interface MonthJournalRow {
  id: string;
  transactionId: string;
  status: JournalEntryStatus;
  accountTitle: string;
  lines: {
    accountTitle: string;
    subAccountTitle: string | null;
    side: JournalLineSide;
    amount: number;
  }[];
}

export interface ReadinessEvaluationInput {
  transactions: MonthTransactionRow[];
  journals: MonthJournalRow[];
}

export interface ReadinessEvaluationResult {
  readinessStatus: MonthClosingReadinessStatus;
  canCloseMonth: boolean;
  reasons: ReadinessReason[];
  checks: Record<string, boolean>;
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
}

function countByStatus(
  transactions: MonthTransactionRow[],
): ReadinessEvaluationResult['transactionCounts'] {
  const counts = {
    raw: 0,
    needReview: 0,
    userConfirmed: 0,
    accountingProcessing: 0,
    accountingConfirmed: 0,
    totalInMonth: transactions.length,
  };
  for (const tx of transactions) {
    switch (tx.status) {
      case TransactionStatus.RAW:
        counts.raw += 1;
        break;
      case TransactionStatus.NEED_REVIEW:
        counts.needReview += 1;
        break;
      case TransactionStatus.USER_CONFIRMED:
        counts.userConfirmed += 1;
        break;
      case TransactionStatus.ACCOUNTING_PROCESSING:
        counts.accountingProcessing += 1;
        break;
      case TransactionStatus.ACCOUNTING_CONFIRMED:
        counts.accountingConfirmed += 1;
        break;
      default:
        break;
    }
  }
  return counts;
}

function validateJournalLines(journal: MonthJournalRow): {
  balanced: boolean;
  missingSubAccount: boolean;
} {
  let debit = 0;
  let credit = 0;
  let missingSubAccount = false;

  for (const line of journal.lines) {
    if (line.side === JournalLineSide.DEBIT) {
      debit += line.amount;
      const needsSub =
        line.side === JournalLineSide.DEBIT &&
        line.accountTitle === journal.accountTitle &&
        !COUNTER_ACCOUNTS.has(line.accountTitle) &&
        line.accountTitle !== INPUT_VAT_ACCOUNT;
      if (needsSub && !line.subAccountTitle?.trim()) {
        missingSubAccount = true;
      }
    } else {
      credit += line.amount;
    }
  }

  return { balanced: debit === credit && debit > 0, missingSubAccount };
}

export function evaluateMonthReadiness(
  input: ReadinessEvaluationInput,
): ReadinessEvaluationResult {
  const { transactions, journals } = input;
  const transactionCounts = countByStatus(transactions);
  const journalByTx = new Map(journals.map((j) => [j.transactionId, j]));

  const reasons: ReadinessReason[] = [];

  let imbalanced = 0;
  let missingSubAccount = 0;
  let draft = 0;
  let posted = 0;

  // BLOCKED: RAW
  if (transactionCounts.raw > 0) {
    reasons.push({
      code: ClosingReadinessRule.RAW_TRANSACTION_EXISTS,
      count: transactionCounts.raw,
      message: `업로드만 된 거래 ${transactionCounts.raw}건`,
    });
  }

  // BLOCKED / journal integrity for confirmed
  const confirmedTxs = transactions.filter(
    (t) => t.status === TransactionStatus.ACCOUNTING_CONFIRMED,
  );
  const confirmedWithoutJournal: string[] = [];
  const journalNotConfirmed: string[] = [];
  const imbalancedJournalIds: string[] = [];
  const subAccountMissingJournalIds: string[] = [];

  for (const tx of confirmedTxs) {
    const journal = journalByTx.get(tx.id);
    if (!journal) {
      confirmedWithoutJournal.push(tx.id);
      continue;
    }
    if (journal.status !== JournalEntryStatus.CONFIRMED) {
      journalNotConfirmed.push(tx.id);
      draft += 1;
      continue;
    }
    posted += 1;
    const v = validateJournalLines(journal);
    if (!v.balanced) {
      imbalanced += 1;
      imbalancedJournalIds.push(journal.id);
    }
    if (v.missingSubAccount) {
      missingSubAccount += 1;
      subAccountMissingJournalIds.push(journal.id);
    }
  }

  if (confirmedWithoutJournal.length > 0) {
    reasons.push({
      code: ClosingReadinessRule.CONFIRMED_WITHOUT_JOURNAL,
      count: confirmedWithoutJournal.length,
      message: `회계처리 완료인데 전표 없음 ${confirmedWithoutJournal.length}건`,
      transactionIds: confirmedWithoutJournal.slice(0, 20),
    });
  }
  if (journalNotConfirmed.length > 0) {
    reasons.push({
      code: ClosingReadinessRule.JOURNAL_NOT_CONFIRMED,
      count: journalNotConfirmed.length,
      message: `전표 미확정(DRAFT) ${journalNotConfirmed.length}건`,
      transactionIds: journalNotConfirmed.slice(0, 20),
    });
  }
  if (imbalancedJournalIds.length > 0) {
    reasons.push({
      code: ClosingReadinessRule.JOURNAL_DEBIT_CREDIT_MISMATCH,
      count: imbalancedJournalIds.length,
      message: `차·대 불일치 전표 ${imbalancedJournalIds.length}건`,
      journalEntryIds: imbalancedJournalIds.slice(0, 20),
    });
  }
  if (subAccountMissingJournalIds.length > 0) {
    reasons.push({
      code: ClosingReadinessRule.JOURNAL_SUB_ACCOUNT_MISSING,
      count: subAccountMissingJournalIds.length,
      message: `보조계정 누락 전표 ${subAccountMissingJournalIds.length}건`,
      journalEntryIds: subAccountMissingJournalIds.slice(0, 20),
    });
  }

  // NEED_ACTION
  if (transactionCounts.needReview > 0) {
    reasons.push({
      code: ClosingReadinessRule.NEED_REVIEW_EXISTS,
      count: transactionCounts.needReview,
      message: `확인 필요 거래 ${transactionCounts.needReview}건`,
    });
  }
  if (transactionCounts.userConfirmed > 0) {
    reasons.push({
      code: ClosingReadinessRule.USER_CONFIRMED_EXISTS,
      count: transactionCounts.userConfirmed,
      message: `회계 확정 대기 ${transactionCounts.userConfirmed}건`,
    });
  }
  if (transactionCounts.accountingProcessing > 0) {
    reasons.push({
      code: ClosingReadinessRule.ACCOUNTING_PROCESSING_EXISTS,
      count: transactionCounts.accountingProcessing,
      message: `회계 처리 중 ${transactionCounts.accountingProcessing}건`,
    });
  }

  const unansweredTxIds: string[] = [];
  const memoMissingTxIds: string[] = [];

  for (const tx of transactions) {
    const pendingQuestions = tx.reviewQuestions.filter(
      (q) => q.status === ReviewQuestionStatus.PENDING,
    );
    if (pendingQuestions.length > 0) {
      unansweredTxIds.push(tx.id);
    }

    const memoCtx: ReviewMemoContext = {
      status: tx.status,
      amount: tx.amount,
      accountTitle: tx.accountTitle,
      suggestedAccountTitle: tx.suggestedAccountTitle,
      reviewQuestions: tx.reviewQuestions,
    };
    if (
      isReviewMemoRequired(memoCtx) &&
      !isMemoBodyValid(tx.memoBody) &&
      (tx.status === TransactionStatus.NEED_REVIEW ||
        tx.status === TransactionStatus.USER_CONFIRMED)
    ) {
      memoMissingTxIds.push(tx.id);
    }
  }

  if (unansweredTxIds.length > 0) {
    reasons.push({
      code: ClosingReadinessRule.UNANSWERED_REVIEW_QUESTION,
      count: unansweredTxIds.length,
      message: `미답변 질문 ${unansweredTxIds.length}건`,
      transactionIds: unansweredTxIds.slice(0, 20),
    });
  }
  if (memoMissingTxIds.length > 0) {
    reasons.push({
      code: ClosingReadinessRule.REVIEW_MEMO_REQUIRED_MISSING,
      count: memoMissingTxIds.length,
      message: `메모 필수 미작성 ${memoMissingTxIds.length}건`,
      transactionIds: memoMissingTxIds.slice(0, 20),
    });
  }

  const blockedCodes = new Set<ClosingReadinessRuleCode>([
    ClosingReadinessRule.RAW_TRANSACTION_EXISTS,
    ClosingReadinessRule.CONFIRMED_WITHOUT_JOURNAL,
    ClosingReadinessRule.JOURNAL_NOT_CONFIRMED,
    ClosingReadinessRule.JOURNAL_DEBIT_CREDIT_MISMATCH,
    ClosingReadinessRule.JOURNAL_SUB_ACCOUNT_MISSING,
  ]);

  const needActionCodes = new Set<ClosingReadinessRuleCode>([
    ClosingReadinessRule.NEED_REVIEW_EXISTS,
    ClosingReadinessRule.USER_CONFIRMED_EXISTS,
    ClosingReadinessRule.ACCOUNTING_PROCESSING_EXISTS,
    ClosingReadinessRule.UNANSWERED_REVIEW_QUESTION,
    ClosingReadinessRule.REVIEW_MEMO_REQUIRED_MISSING,
  ]);

  const hasBlocked = reasons.some((r) => blockedCodes.has(r.code));
  const hasNeedAction = reasons.some((r) => needActionCodes.has(r.code));

  let readinessStatus: MonthClosingReadinessStatus;
  if (hasBlocked) {
    readinessStatus = MonthClosingReadinessStatus.BLOCKED;
  } else if (hasNeedAction) {
    readinessStatus = MonthClosingReadinessStatus.NEED_ACTION;
  } else {
    readinessStatus = MonthClosingReadinessStatus.CLOSABLE;
  }

  const checks = {
    noRawInMonth: transactionCounts.raw === 0,
    noNeedReviewInMonth: transactionCounts.needReview === 0,
    noUserConfirmedInMonth: transactionCounts.userConfirmed === 0,
    noAccountingProcessingInMonth: transactionCounts.accountingProcessing === 0,
    allConfirmedHavePostedJournal:
      confirmedWithoutJournal.length === 0 && journalNotConfirmed.length === 0,
    allJournalsBalanced: imbalancedJournalIds.length === 0,
    allExpenseLinesHaveSubAccount: subAccountMissingJournalIds.length === 0,
  };

  return {
    readinessStatus,
    canCloseMonth: readinessStatus === MonthClosingReadinessStatus.CLOSABLE,
    reasons: reasons.slice(0, 10),
    checks,
    transactionCounts,
    journalCounts: {
      posted,
      draft,
      imbalanced,
      missingSubAccount,
    },
  };
}
