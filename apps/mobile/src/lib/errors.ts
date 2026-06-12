import type { ApiErrorBody } from '@/api/types';

const MESSAGES: Record<string, string> = {
  VAT_RULE_CONFLICT:
    '선택한 계정과목과 부가세 조합을 확인해주세요.',
  TRANSACTION_NOT_EDITABLE:
    '이미 확정된 거래는 수정할 수 없습니다.',
  FORBIDDEN_CORPORATION_ACCESS:
    '이 회사 데이터에 접근할 수 없습니다.',
  CORPORATION_ACCESS_DENIED:
    '이 회사 데이터에 접근할 수 없습니다.',
  BANK_BALANCE_MISMATCH:
    '은행 잔액이 맞지 않습니다. 업로드한 자료를 확인해주세요.',
  UNCONFIRMED_TRANSACTION_EXISTS:
    '아직 확인하지 않은 거래가 있습니다. 검토를 먼저 완료해주세요.',
  REVIEW_ANSWER_REQUIRED:
    '검토 질문에 답변해주세요.',
  REVIEW_MEMO_REQUIRED:
    '확인필요 거래는 메모를 5자 이상 입력해주세요.',
  CLASSIFICATION_NOT_CONFIRMED:
    '분류 확정 후에 회계 확정할 수 있습니다.',
  TRANSACTION_NOT_CONFIRMED:
    '거래 확정 조건을 충족하지 못했습니다.',
  NEED_REVIEW_EXISTS:
    '검토가 필요한 거래가 남아 있습니다.',
  INVALID_TRANSACTION_STATUS:
    '현재 거래 상태에서는 이 작업을 할 수 없습니다.',
  INVALID_STATE_TRANSITION:
    '현재 상태에서는 이 작업을 할 수 없습니다.',
  FILE_PARSE_FAILED:
    '파일을 읽는 중 오류가 발생했습니다. 형식을 확인해주세요.',
  UNSUPPORTED_FILE_FORMAT:
    '지원하지 않는 파일 형식입니다.',
  DUPLICATE_UPLOAD_CANDIDATE:
    '중복 가능성이 있는 파일입니다. 다음 단계에서 해결할 수 있습니다.',
  VALIDATION_ERROR:
    '입력값을 확인해주세요.',
  INVALID_TOKEN:
    '로그인이 만료되었습니다. 다시 로그인해주세요.',
  UNAUTHORIZED:
    '로그인이 필요합니다.',
  AUTH_USER_NOT_FOUND:
    '사용자 등록이 필요합니다. 앱을 다시 시작해주세요.',
  NOT_FOUND:
    '요청한 데이터를 찾을 수 없습니다.',
  FORBIDDEN:
    '권한이 없습니다.',
  JOURNAL_CREATION_FAILED:
    '회계 전표 생성에 실패했습니다. 잠시 후 다시 시도해주세요.',
  PAYROLL_REOPEN_BLOCKED:
    '통장에서 급여·세금 상계가 완료된 달은 마감 취소할 수 없습니다.',
};

export function userMessageFromError(error: ApiErrorBody): string {
  const msg = error.message?.trim();
  if (
    msg &&
    !msg.includes('_') &&
    (error.code !== 'VALIDATION_ERROR' || msg !== 'Validation failed')
  ) {
    return msg;
  }
  const mapped = MESSAGES[error.code];
  if (mapped) return mapped;
  return '요청을 처리하지 못했습니다. 잠시 후 다시 시도해주세요.';
}

export function detailHint(error: ApiErrorBody): string | null {
  const details = error.details;
  if (!details || Object.keys(details).length === 0) return null;
  try {
    const text = JSON.stringify(details, null, 0);
    if (text.length > 200) return `${text.slice(0, 200)}…`;
    return text;
  } catch {
    return null;
  }
}
