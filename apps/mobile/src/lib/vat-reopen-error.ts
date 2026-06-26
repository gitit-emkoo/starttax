import { ApiError } from '@/api/client';

export function monthReopenBlockedAlert(error: Error): {
  title: string;
  message: string;
} {
  if (error instanceof ApiError) {
    if (error.code === 'VAT_NEED_EXPERT_REVIEW') {
      return {
        title: '확정 부가세 신고 완료',
        message: error.message,
      };
    }
    if (error.code === 'VAT_REOPEN_PROVISIONAL') {
      return {
        title: '예정 부가세 신고 완료',
        message: error.message,
      };
    }
  }

  return {
    title: '마감을 취소할 수 없습니다',
    message: error.message,
  };
}
