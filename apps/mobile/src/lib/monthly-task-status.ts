import type { ClosingMonthlySummaryData } from '@/api/types';
import type { MonthlyTaskId } from '@/constants/monthlyTasks';
import {
  cardUploadCheckState,
  isBankUploadUnlocked,
  isLedgerMonthClosed,
  isTaskPressable,
  isUploadTaskId,
  taxUploadCheckState,
  type UploadAxisCheckState,
} from './monthly-task-gates';

export type TaskDisplayStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'NEED_ACTION'
  | 'COMPLETED'
  | 'DISABLED'
  | 'LOCKED';

export function taskStatusForMonth(
  taskId: MonthlyTaskId,
  summary: ClosingMonthlySummaryData | undefined,
  enabled: boolean,
): TaskDisplayStatus {
  if (!enabled) return 'DISABLED';
  if (!summary) return 'NOT_STARTED';

  // 마감된 달: 업로드 축은 이미 끝난 상태 → ✓만 보이게 COMPLETED (LOCKED「대기」는 선행 조건 대기용)
  if (isLedgerMonthClosed(summary) && isUploadTaskId(taskId)) {
    return 'COMPLETED';
  }

  const recon = summary.reconciliation;

  switch (taskId) {
    case 'payroll_expense':
      return 'NOT_STARTED';
    case 'card_upload': {
      const check = cardUploadCheckState(summary);
      if (check === 'DONE') return 'COMPLETED';
      if (check === 'PENDING_REVIEW') return 'NEED_ACTION';
      return 'NOT_STARTED';
    }
    case 'tax_invoice': {
      const check = taxUploadCheckState(summary);
      if (check === 'DONE') return 'COMPLETED';
      if (check === 'PENDING_REVIEW') return 'NEED_ACTION';
      return 'NOT_STARTED';
    }
    case 'bank_upload':
      if (!isBankUploadUnlocked(summary)) return 'LOCKED';
      if (
        (recon?.unpostedCandidateCount ?? 0) > 0 ||
        (recon?.unpostedApCandidateCount ?? 0) > 0 ||
        (recon?.unpostedArCandidateCount ?? 0) > 0 ||
        (recon?.misclassifiedBankExpenseCount ?? 0) > 0
      ) {
        return 'NEED_ACTION';
      }
      return 'IN_PROGRESS';
    case 'month_close':
      if (summary.displayStatus === 'MONTH_CLOSED') return 'COMPLETED';
      if (summary.canShowHomeCloseButton) return 'IN_PROGRESS';
      if (!isBankUploadUnlocked(summary)) return 'LOCKED';
      return 'IN_PROGRESS';
    default:
      return 'NOT_STARTED';
  }
}

export function uploadCheckStateForTask(
  taskId: MonthlyTaskId,
  summary: ClosingMonthlySummaryData | undefined,
): UploadAxisCheckState | null {
  if (taskId === 'card_upload') return cardUploadCheckState(summary);
  if (taskId === 'tax_invoice') return taxUploadCheckState(summary);
  return null;
}

export function taskStatusLabel(status: TaskDisplayStatus): string {
  switch (status) {
    case 'NOT_STARTED':
      return '시작 전';
    case 'IN_PROGRESS':
      return '진행 중';
    case 'NEED_ACTION':
      return '확인 필요';
    case 'COMPLETED':
      return '완료';
    case 'LOCKED':
      return '대기';
    case 'DISABLED':
      return '준비 중';
  }
}

export { isTaskPressable } from './monthly-task-gates';
