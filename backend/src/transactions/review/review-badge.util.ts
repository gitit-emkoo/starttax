import { TransactionStatus } from '@prisma/client';

/** 모바일 reviewBadge SSoT */
export type ReviewBadgeKind =
  | 'NEEDS_CONFIRMATION'
  | 'ACCOUNTING_PENDING'
  | 'ACCOUNTING_COMPLETED';

export function resolveReviewBadge(status: TransactionStatus): ReviewBadgeKind {
  switch (status) {
    case TransactionStatus.ACCOUNTING_CONFIRMED:
    case TransactionStatus.FILED_CONNECTED:
    case TransactionStatus.CLOSING_CONNECTED:
      return 'ACCOUNTING_COMPLETED';
    case TransactionStatus.USER_CONFIRMED:
      return 'ACCOUNTING_PENDING';
    case TransactionStatus.ACCOUNTING_PROCESSING:
      return 'NEEDS_CONFIRMATION';
    case TransactionStatus.NEED_REVIEW:
    case TransactionStatus.RAW:
    default:
      return 'NEEDS_CONFIRMATION';
  }
}
