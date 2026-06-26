/** docs/03 §5 — 근로소득 지급명세서: 전년 귀속 → 다음 해 3월 제출 */

/** payment_statement_filings.payment_month — 연간 귀속 연도 식별용 (12 = 연간) */
export const EMPLOYED_INCOME_ANNUAL_PAYMENT_MONTH = 12;

export const EMPLOYED_INCOME_FILING_MONTH = 3;

export function employedIncomeFilingDue(taxYear: number): {
  year: number;
  month: number;
} {
  return { year: taxYear + 1, month: EMPLOYED_INCOME_FILING_MONTH };
}

export function formatEmployedTaxYearLabel(taxYear: number): string {
  return `${taxYear}년`;
}

export function formatEmployedFilingDueLabel(taxYear: number): string {
  const due = employedIncomeFilingDue(taxYear);
  return `${due.year}년 ${due.month}월`;
}
