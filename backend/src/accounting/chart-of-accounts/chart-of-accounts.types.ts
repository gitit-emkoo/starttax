/** docs/11 — MVP 계정 항목 (Phase A subset) */
export interface ChartAccountEntry {
  accountTitle: string;
  subAccountTitle: string;
  displayLabel: string;
  closingEligible: boolean;
}

export const DEFENSE_ACCOUNT_TITLE = '기타확인필요';
export const DEFENSE_SUB_ACCOUNT_TITLE = '미분류범위밖거래';
export const MISC_EXPENSE_ACCOUNT_TITLE = '잡비';
export const MISC_EXPENSE_SUB_ACCOUNT_TITLE = '기타소액비용';
