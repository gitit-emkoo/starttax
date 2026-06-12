import { TransactionStatus } from '@prisma/client';
import { compareReviewListItems } from './review-list-sort.util';

describe('compareReviewListItems', () => {
  const base = {
    transactionDate: new Date('2026-05-10'),
    createdAt: new Date('2026-05-10T10:00:00Z'),
  };

  it('NEED_REVIEW comes before ACCOUNTING_CONFIRMED', () => {
    const sorted = [
      { ...base, status: TransactionStatus.ACCOUNTING_CONFIRMED },
      { ...base, status: TransactionStatus.NEED_REVIEW },
    ].sort(compareReviewListItems);
    expect(sorted[0].status).toBe(TransactionStatus.NEED_REVIEW);
  });
});
