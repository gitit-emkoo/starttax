import { GreyQuestionType, TransactionStatus } from '@prisma/client';
import {
  isHighAmountTransaction,
  isReviewMemoRequired,
  REVIEW_MEMO_MIN_LENGTH,
} from './review-memo.policy';

describe('review-memo.policy', () => {
  it('NEED_REVIEW는 항상 메모 필수', () => {
    expect(
      isReviewMemoRequired({
        status: TransactionStatus.NEED_REVIEW,
        amount: 1000,
        reviewQuestions: [],
      }),
    ).toBe(true);
  });

  it('질문이 있으면 메모 필수', () => {
    expect(
      isReviewMemoRequired({
        status: TransactionStatus.USER_CONFIRMED,
        amount: 1000,
        reviewQuestions: [
          {
            questionType: GreyQuestionType.MARKET_PURCHASE,
            status: 'ANSWERED',
          },
        ],
      }),
    ).toBe(true);
  });

  it('고액 threshold 초과 시 메모 필수', () => {
    expect(
      isReviewMemoRequired({
        status: TransactionStatus.USER_CONFIRMED,
        amount: 60_000,
        reviewQuestions: [],
      }),
    ).toBe(true);
    expect(isHighAmountTransaction(60_000)).toBe(true);
  });

  it('REVIEW_MEMO_MIN_LENGTH = 5', () => {
    expect(REVIEW_MEMO_MIN_LENGTH).toBe(5);
  });
});
