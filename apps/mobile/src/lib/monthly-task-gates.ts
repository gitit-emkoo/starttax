import type { ClosingMonthlySummaryData } from '@/api/types';
import type { MonthlyTaskId } from '@/constants/monthlyTasks';

/** docs/22 — 업로드 축 완료 체크 (✓) */
export type UploadAxisCheckState = 'NOT_STARTED' | 'PENDING_REVIEW' | 'DONE';

export function getExpenseOccurrence(summary: ClosingMonthlySummaryData | undefined) {
  return summary?.expenseOccurrence;
}

export function isLedgerMonthClosed(
  summary: ClosingMonthlySummaryData | undefined,
): boolean {
  return summary?.isMonthClosed === true;
}

const UPLOAD_TASK_IDS = new Set<MonthlyTaskId>([
  'card_upload',
  'tax_invoice',
  'bank_upload',
]);

export function isUploadTaskId(taskId: MonthlyTaskId): boolean {
  return UPLOAD_TASK_IDS.has(taskId);
}

export function isBankUploadUnlocked(
  summary: ClosingMonthlySummaryData | undefined,
): boolean {
  const axis = getExpenseOccurrence(summary);
  if (!axis) return true;
  return axis.bankUploadUnlocked;
}

export type BankUploadLockReason = 'card_tax' | 'payroll_expense';

export function bankUploadLockReason(
  summary: ClosingMonthlySummaryData | undefined,
): BankUploadLockReason | null {
  if (isBankUploadUnlocked(summary)) return null;
  const axis = getExpenseOccurrence(summary);
  if (!axis) return null;
  if (!axis.cardAxisReady || !axis.taxAxisReady) return 'card_tax';
  if (axis.payrollExpense?.applies && !axis.payrollExpense.expenseReady) {
    return 'payroll_expense';
  }
  return 'card_tax';
}

export function bankUploadLockMessage(
  summary: ClosingMonthlySummaryData | undefined,
): string {
  const reason = bankUploadLockReason(summary);
  if (reason === 'payroll_expense') {
    return '급여 발생전표를 확정한 뒤 통장을 업로드할 수 있습니다.';
  }
  return '카드·세금계산서를 모두 회계확정한 뒤 통장을 업로드할 수 있습니다.';
}

export function uploadAxisCheckState(
  axis: { uploaded: boolean; pending: number; confirmed: number } | undefined,
): UploadAxisCheckState {
  if (!axis?.uploaded) return 'NOT_STARTED';
  if (axis.pending > 0) return 'PENDING_REVIEW';
  if (axis.confirmed > 0) return 'DONE';
  return 'NOT_STARTED';
}

export function cardUploadCheckState(
  summary: ClosingMonthlySummaryData | undefined,
): UploadAxisCheckState {
  return uploadAxisCheckState(getExpenseOccurrence(summary)?.card);
}

export function taxUploadCheckState(
  summary: ClosingMonthlySummaryData | undefined,
): UploadAxisCheckState {
  const expense = getExpenseOccurrence(summary);
  if (expense?.taxAxisReady) return 'DONE';
  const purchase = expense?.taxInvoicePurchase;
  const sales = expense?.taxInvoiceSales;
  if (
    (purchase?.uploaded && purchase.pending > 0) ||
    (sales?.uploaded && sales.pending > 0)
  ) {
    return 'PENDING_REVIEW';
  }
  return 'NOT_STARTED';
}

export function isTaskPressable(
  taskId: MonthlyTaskId,
  summary: ClosingMonthlySummaryData | undefined,
  enabled: boolean,
): boolean {
  if (!enabled) return false;
  if (taskId === 'payroll_expense') return true;
  if (isLedgerMonthClosed(summary) && isUploadTaskId(taskId)) return false;
  if (
    (taskId === 'card_sales_upload' ||
      taskId === 'cash_receipt_purchase') &&
    isLedgerMonthClosed(summary)
  ) {
    return false;
  }
  if (taskId === 'bank_upload') return isBankUploadUnlocked(summary);
  return true;
}
