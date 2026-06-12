import {
  GreyQuestionType,
  ReviewQuestionStatus,
  TransactionStatus,
} from '@prisma/client';
import {
  CAFE_AMOUNT_THRESHOLD,
  MEAL_AMOUNT_THRESHOLD,
  MART_CONVENIENCE_AMOUNT_THRESHOLD,
} from '../../accounting/rules/category/amount-threshold.policy';

export const REVIEW_MEMO_MIN_LENGTH = 5;

const RISKY_ACCOUNT_TITLES = new Set([
  '접대비',
  '비품',
  '외주비',
  '차량유지비',
]);

const RISKY_QUESTION_TYPES = new Set<GreyQuestionType>([
  GreyQuestionType.MEAL_EXPENSE,
  GreyQuestionType.VEHICLE_EXPENSE,
  GreyQuestionType.RETAIL_AMBIGUOUS,
  GreyQuestionType.MARKET_PURCHASE,
  GreyQuestionType.INTENT_PURPOSE,
]);

export interface ReviewMemoContext {
  status: TransactionStatus;
  amount: number;
  accountTitle?: string | null;
  suggestedAccountTitle?: string | null;
  reviewQuestions: {
    questionType: GreyQuestionType;
    status: ReviewQuestionStatus;
  }[];
}

export function isHighAmountTransaction(amount: number): boolean {
  return (
    amount > MEAL_AMOUNT_THRESHOLD ||
    amount > CAFE_AMOUNT_THRESHOLD ||
    amount > MART_CONVENIENCE_AMOUNT_THRESHOLD
  );
}

export function isReviewMemoRequired(ctx: ReviewMemoContext): boolean {
  if (ctx.status === TransactionStatus.NEED_REVIEW) {
    return true;
  }

  if (ctx.reviewQuestions.length > 0) {
    return true;
  }

  if (isHighAmountTransaction(ctx.amount)) {
    return true;
  }

  const account = ctx.accountTitle ?? ctx.suggestedAccountTitle;
  if (account && RISKY_ACCOUNT_TITLES.has(account)) {
    return true;
  }

  if (
    ctx.reviewQuestions.some((q) => RISKY_QUESTION_TYPES.has(q.questionType))
  ) {
    return true;
  }

  return false;
}

export function isMemoBodyValid(body: string | null | undefined): boolean {
  return (body?.trim().length ?? 0) >= REVIEW_MEMO_MIN_LENGTH;
}
