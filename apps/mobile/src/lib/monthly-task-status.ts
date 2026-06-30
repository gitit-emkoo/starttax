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
  | 'WAIVED'
  | 'DISABLED'
  | 'LOCKED';

function waivableAxisStatus(
  axis:
    | {
        uploaded: boolean;
        pending: number;
        confirmed: number;
        waived: boolean;
      }
    | undefined,
): TaskDisplayStatus {
  if (axis?.waived) return 'WAIVED';
  if (axis?.uploaded && axis.pending === 0 && axis.confirmed > 0) {
    return 'COMPLETED';
  }
  if (axis?.uploaded && axis.pending > 0) return 'NEED_ACTION';
  return 'NOT_STARTED';
}

function taxInvoiceTaskStatus(
  expense: ClosingMonthlySummaryData['expenseOccurrence'],
): TaskDisplayStatus {
  const purchase = expense?.taxInvoicePurchase;
  const sales = expense?.taxInvoiceSales;
  if (!purchase || !sales) return 'NOT_STARTED';

  const purchaseStatus = waivableAxisStatus(purchase);
  const salesStatus = waivableAxisStatus(sales);

  if (purchaseStatus === 'WAIVED' && salesStatus === 'WAIVED') return 'WAIVED';
  if (
    (purchaseStatus === 'COMPLETED' || purchaseStatus === 'WAIVED') &&
    (salesStatus === 'COMPLETED' || salesStatus === 'WAIVED')
  ) {
    return 'COMPLETED';
  }
  if (purchaseStatus === 'NEED_ACTION' || salesStatus === 'NEED_ACTION') {
    return 'NEED_ACTION';
  }
  if (purchaseStatus !== 'NOT_STARTED' || salesStatus !== 'NOT_STARTED') {
    return 'IN_PROGRESS';
  }
  return 'NOT_STARTED';
}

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
  const expense = summary.expenseOccurrence;

  switch (taskId) {
    case 'payroll_expense':
      return 'NOT_STARTED';
    case 'card_upload': {
      const check = cardUploadCheckState(summary);
      if (check === 'DONE') return 'COMPLETED';
      if (check === 'PENDING_REVIEW') return 'NEED_ACTION';
      return 'NOT_STARTED';
    }
    case 'card_sales_upload':
      return waivableAxisStatus(expense?.cardSales);
    case 'tax_invoice':
      return taxInvoiceTaskStatus(expense);
    case 'cash_receipt_purchase':
      return waivableAxisStatus(expense?.cashReceiptPurchase);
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
    case 'WAIVED':
      return '해당 없음';
    case 'LOCKED':
      return '대기';
    case 'DISABLED':
      return '준비 중';
  }
}

export { isTaskPressable } from './monthly-task-gates';
