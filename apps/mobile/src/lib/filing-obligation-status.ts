export type FilingDisplayStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'DISABLED';

export function filingStatusLabel(status: FilingDisplayStatus): string {
  switch (status) {
    case 'NOT_STARTED':
      return '시작 전';
    case 'IN_PROGRESS':
      return '진행 중';
    case 'COMPLETED':
      return '완료';
    case 'DISABLED':
      return '준비 중';
  }
}

export function filingStatusForItem(enabled: boolean): FilingDisplayStatus {
  if (!enabled) return 'DISABLED';
  return 'NOT_STARTED';
}
