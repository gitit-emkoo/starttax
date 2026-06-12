import { TransactionStatus } from '@prisma/client';

/**
 * SSoT: docs/08 + ACCOUNTING_PROCESSING (전표 생성 중)
 */
export const TRANSACTION_ALLOWED_TRANSITIONS: Readonly<
  Record<TransactionStatus, readonly TransactionStatus[]>
> = {
  [TransactionStatus.RAW]: [TransactionStatus.NEED_REVIEW],
  [TransactionStatus.NEED_REVIEW]: [TransactionStatus.USER_CONFIRMED],
  [TransactionStatus.USER_CONFIRMED]: [TransactionStatus.ACCOUNTING_PROCESSING],
  [TransactionStatus.ACCOUNTING_PROCESSING]: [
    TransactionStatus.ACCOUNTING_CONFIRMED,
    TransactionStatus.NEED_REVIEW, // journal validation failure
    TransactionStatus.USER_CONFIRMED, // legacy rollback (avoid new use)
  ],
  [TransactionStatus.ACCOUNTING_CONFIRMED]: [
    TransactionStatus.FILED_CONNECTED,
    TransactionStatus.NEED_REVIEW, // misclassified bank card expense repair only
  ],
  [TransactionStatus.FILED_CONNECTED]: [TransactionStatus.CLOSING_CONNECTED],
  [TransactionStatus.CLOSING_CONNECTED]: [],
};

export function isTransactionTransitionAllowed(
  from: TransactionStatus,
  to: TransactionStatus,
): boolean {
  const allowed = TRANSACTION_ALLOWED_TRANSITIONS[from];
  return allowed?.includes(to) ?? false;
}
