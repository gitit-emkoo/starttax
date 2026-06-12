import type { TransactionStatus } from '@/api/types';

export const TRANSACTION_STATUS_LABEL: Record<TransactionStatus, string> = {
  RAW: '정리 전',
  NEED_REVIEW: '확인 필요',
  USER_CONFIRMED: '분류 확정됨',
  ACCOUNTING_PROCESSING: '처리 중',
  ACCOUNTING_CONFIRMED: '회계 확정 완료',
  FILED_CONNECTED: '신고 연결됨',
  CLOSING_CONNECTED: '결산 연결됨',
};

export function canPatchReview(status: TransactionStatus, editable: boolean): boolean {
  if (!editable) return false;
  return status === 'NEED_REVIEW' || status === 'RAW';
}

export function canConfirmClassification(
  status: TransactionStatus,
  editable: boolean,
): boolean {
  return editable && status === 'NEED_REVIEW';
}

export function canConfirmAccounting(status: TransactionStatus): boolean {
  return status === 'USER_CONFIRMED';
}

export function isLocked(status: TransactionStatus): boolean {
  return (
    status === 'ACCOUNTING_PROCESSING' ||
    status === 'ACCOUNTING_CONFIRMED' ||
    status === 'FILED_CONNECTED' ||
    status === 'CLOSING_CONNECTED'
  );
}
