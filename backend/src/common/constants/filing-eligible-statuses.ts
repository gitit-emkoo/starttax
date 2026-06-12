import { TransactionStatus } from '@prisma/client';

/**
 * 신고·결산 엔진은 ACCOUNTING_CONFIRMED 이상만 사용 (SSoT #8).
 */
export const FILING_ENGINE_MIN_STATUS = TransactionStatus.ACCOUNTING_CONFIRMED;

export const FILING_ELIGIBLE_TRANSACTION_STATUSES: TransactionStatus[] = [
  TransactionStatus.ACCOUNTING_CONFIRMED,
  TransactionStatus.FILED_CONNECTED,
  TransactionStatus.CLOSING_CONNECTED,
];

export function isFilingEngineEligible(status: TransactionStatus): boolean {
  return FILING_ELIGIBLE_TRANSACTION_STATUSES.includes(status);
}
