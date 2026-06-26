import type { UploadType } from '@/api/types';

export const UPLOAD_TYPE_OPTIONS: { value: UploadType; label: string }[] = [
  { value: 'CARD_CSV', label: '카드 CSV' },
  { value: 'BANK_CSV', label: '은행 CSV' },
  { value: 'HOMETAX_EXCEL', label: '홈택스 Excel' },
  { value: 'HOMETAX_CARD_SALES', label: '홈택스 카드매출' },
  { value: 'TAX_INVOICE', label: '세금계산서' },
  { value: 'CASH_RECEIPT', label: '현금영수증' },
];

export const PARSER_JOB_STATUS_LABEL: Record<string, string> = {
  PENDING: '대기 중',
  PROCESSING: '처리 중',
  COMPLETED: '완료',
  COMPLETED_WITH_ERRORS: '완료 (일부 오류)',
  FAILED: '실패',
  DUPLICATE_CANDIDATE: '중복 후보',
};
