import {
  GreyQuestionType,
  JournalEntryStatus,
  JournalLineSide,
  MonthClosingReadinessStatus,
  ReviewQuestionStatus,
  TransactionStatus,
} from '@prisma/client';
import { REVIEW_MEMO_MIN_LENGTH } from '../transactions/review/review-memo.policy';
import { ClosingReadinessRule } from './closing-readiness.codes';
import { evaluateMonthReadiness } from './closing-readiness.evaluator';

describe('evaluateMonthReadiness', () => {
  const baseTx = {
    amount: 10000,
    accountTitle: '복리후생비',
    suggestedAccountTitle: '복리후생비',
    reviewQuestions: [] as {
      questionType: GreyQuestionType;
      status: ReviewQuestionStatus;
    }[],
    memoBody: 'x'.repeat(REVIEW_MEMO_MIN_LENGTH),
  };

  it('returns CLOSABLE when month has only balanced confirmed journals', () => {
    const result = evaluateMonthReadiness({
      transactions: [
        {
          ...baseTx,
          id: 'tx1',
          status: TransactionStatus.ACCOUNTING_CONFIRMED,
        },
      ],
      journals: [
        {
          id: 'je1',
          transactionId: 'tx1',
          status: JournalEntryStatus.CONFIRMED,
          accountTitle: '복리후생비',
          lines: [
            {
              accountTitle: '복리후생비',
              subAccountTitle: '식대',
              side: JournalLineSide.DEBIT,
              amount: 10000,
            },
            {
              accountTitle: '카드미지급금',
              subAccountTitle: null,
              side: JournalLineSide.CREDIT,
              amount: 10000,
            },
          ],
        },
      ],
    });

    expect(result.readinessStatus).toBe(MonthClosingReadinessStatus.CLOSABLE);
    expect(result.canCloseMonth).toBe(true);
  });

  it('returns NEED_ACTION when NEED_REVIEW exists', () => {
    const result = evaluateMonthReadiness({
      transactions: [
        {
          ...baseTx,
          id: 'tx1',
          status: TransactionStatus.NEED_REVIEW,
        },
      ],
      journals: [],
    });

    expect(result.readinessStatus).toBe(MonthClosingReadinessStatus.NEED_ACTION);
    expect(result.reasons.some((r) => r.code === ClosingReadinessRule.NEED_REVIEW_EXISTS)).toBe(
      true,
    );
  });

  it('returns BLOCKED when RAW exists', () => {
    const result = evaluateMonthReadiness({
      transactions: [
        { ...baseTx, id: 'tx1', status: TransactionStatus.RAW },
      ],
      journals: [],
    });

    expect(result.readinessStatus).toBe(MonthClosingReadinessStatus.BLOCKED);
    expect(result.reasons.some((r) => r.code === ClosingReadinessRule.RAW_TRANSACTION_EXISTS)).toBe(
      true,
    );
  });

  it('returns BLOCKED when confirmed tx has no journal', () => {
    const result = evaluateMonthReadiness({
      transactions: [
        {
          ...baseTx,
          id: 'tx1',
          status: TransactionStatus.ACCOUNTING_CONFIRMED,
        },
      ],
      journals: [],
    });

    expect(result.readinessStatus).toBe(MonthClosingReadinessStatus.BLOCKED);
    expect(
      result.reasons.some((r) => r.code === ClosingReadinessRule.CONFIRMED_WITHOUT_JOURNAL),
    ).toBe(true);
  });

  it('returns BLOCKED on debit/credit mismatch', () => {
    const result = evaluateMonthReadiness({
      transactions: [
        {
          ...baseTx,
          id: 'tx1',
          status: TransactionStatus.ACCOUNTING_CONFIRMED,
        },
      ],
      journals: [
        {
          id: 'je1',
          transactionId: 'tx1',
          status: JournalEntryStatus.CONFIRMED,
          accountTitle: '복리후생비',
          lines: [
            {
              accountTitle: '복리후생비',
              subAccountTitle: '식대',
              side: JournalLineSide.DEBIT,
              amount: 10000,
            },
            {
              accountTitle: '카드미지급금',
              subAccountTitle: null,
              side: JournalLineSide.CREDIT,
              amount: 9000,
            },
          ],
        },
      ],
    });

    expect(result.readinessStatus).toBe(MonthClosingReadinessStatus.BLOCKED);
    expect(
      result.reasons.some((r) => r.code === ClosingReadinessRule.JOURNAL_DEBIT_CREDIT_MISMATCH),
    ).toBe(true);
  });

  it('returns NEED_ACTION when memo required but missing', () => {
    const result = evaluateMonthReadiness({
      transactions: [
        {
          ...baseTx,
          id: 'tx1',
          status: TransactionStatus.NEED_REVIEW,
          memoBody: null,
        },
      ],
      journals: [],
    });

    expect(result.readinessStatus).toBe(MonthClosingReadinessStatus.NEED_ACTION);
    expect(
      result.reasons.some((r) => r.code === ClosingReadinessRule.REVIEW_MEMO_REQUIRED_MISSING),
    ).toBe(true);
  });
});
