import { ReviewQuestionStatus, TransactionStatus } from '@prisma/client';
import {
  isMemoBodyValid,
  isReviewMemoRequired,
  REVIEW_MEMO_MIN_LENGTH,
  type ReviewMemoContext,
} from './review-memo.policy';

export interface ReviewQuestionSnapshot {
  id: string;
  status: ReviewQuestionStatus;
}

export function areAllQuestionsAnswered(
  questions: ReviewQuestionSnapshot[],
  answerByQuestionId: Map<string, string>,
): boolean {
  if (questions.length === 0) {
    return true;
  }
  return questions.every(
    (q) =>
      q.status !== ReviewQuestionStatus.PENDING ||
      answerByQuestionId.has(q.id),
  );
}

export function canConfirmAccountingReview(params: {
  status: TransactionStatus;
  editable: boolean;
  memoContext: ReviewMemoContext;
  memoBody: string | null | undefined;
  questions: ReviewQuestionSnapshot[];
  answerByQuestionId: Map<string, string>;
}): { allowed: boolean; memoRequired: boolean; missingAnswers: boolean; missingMemo: boolean } {
  const memoRequired = isReviewMemoRequired(params.memoContext);
  const missingMemo = memoRequired && !isMemoBodyValid(params.memoBody);
  const missingAnswers =
    params.status === TransactionStatus.NEED_REVIEW &&
    !areAllQuestionsAnswered(params.questions, params.answerByQuestionId);

  const allowed =
    params.editable &&
    (params.status === TransactionStatus.NEED_REVIEW ||
      params.status === TransactionStatus.USER_CONFIRMED) &&
    !missingAnswers &&
    !missingMemo;

  return { allowed, memoRequired, missingAnswers, missingMemo };
}

export { REVIEW_MEMO_MIN_LENGTH };
