/** 사업소득 간이 — 소득세 3% + 지방소득세(소득세의 10%) */
export function calcBusinessIncomeWithholdingParts(grossAmount: number): {
  incomeTax: number;
  localTax: number;
  total: number;
} {
  const incomeTax = Math.floor(grossAmount * 0.03);
  const localTax = Math.floor(incomeTax * 0.1);
  return { incomeTax, localTax, total: incomeTax + localTax };
}

export function calcBusinessIncomeWithholding(grossAmount: number): number {
  return calcBusinessIncomeWithholdingParts(grossAmount).total;
}

export const BUSINESS_INCOME_WITHHOLDING_RATE_LABEL = '3.3%';
