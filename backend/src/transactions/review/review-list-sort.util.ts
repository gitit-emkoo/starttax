import { TransactionStatus } from '@prisma/client';
import type { ReviewBadgeKind } from './review-badge.util';
import { resolveReviewBadge } from './review-badge.util';

/** 거래검토 목록: 확인필요 → 회계확정 대기 → 처리완료 */
const BADGE_SORT_ORDER: Record<ReviewBadgeKind, number> = {
  NEEDS_CONFIRMATION: 0,
  ACCOUNTING_PENDING: 1,
  ACCOUNTING_COMPLETED: 2,
};

export const REVIEW_LIST_DEFAULT_STATUSES: TransactionStatus[] = [
  TransactionStatus.NEED_REVIEW,
  TransactionStatus.USER_CONFIRMED,
  TransactionStatus.ACCOUNTING_CONFIRMED,
];

export function compareReviewListItems<
  T extends {
    status: TransactionStatus;
    transactionDate: Date;
    createdAt: Date;
  },
>(a: T, b: T): number {
  const badgeA = resolveReviewBadge(a.status);
  const badgeB = resolveReviewBadge(b.status);
  const byBadge = BADGE_SORT_ORDER[badgeA] - BADGE_SORT_ORDER[badgeB];
  if (byBadge !== 0) return byBadge;

  const dateDiff = b.transactionDate.getTime() - a.transactionDate.getTime();
  if (dateDiff !== 0) return dateDiff;

  return b.createdAt.getTime() - a.createdAt.getTime();
}
