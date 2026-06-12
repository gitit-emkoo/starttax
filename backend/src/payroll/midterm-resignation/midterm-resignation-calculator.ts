import { childTaxCreditAmount } from '../simplified-tax/child-tax-credit';

/** 소득세법 근로소득공제 — 연간 한도 2,000만 원 */
export function employmentIncomeDeduction(totalTaxableEmploymentIncome: number): number {
  const x = Math.max(0, Math.floor(totalTaxableEmploymentIncome));
  if (x <= 0) return 0;

  let deduction: number;
  if (x <= 5_000_000) {
    deduction = Math.floor(x * 0.7);
  } else if (x <= 15_000_000) {
    deduction = Math.floor(3_500_000 + (x - 5_000_000) * 0.4);
  } else if (x <= 45_000_000) {
    deduction = Math.floor(7_500_000 + (x - 15_000_000) * 0.15);
  } else if (x <= 100_000_000) {
    deduction = Math.floor(12_000_000 + (x - 45_000_000) * 0.05);
  } else {
    deduction = Math.floor(15_000_000 + (x - 100_000_000) * 0.02);
  }

  return Math.min(deduction, 20_000_000);
}

/** 종합소득 과세표준 → 산출세액 (2025 기준 구간) */
export function incomeTaxOnBase(taxBase: number): number {
  const base = Math.max(0, Math.floor(taxBase));
  if (base <= 14_000_000) {
    return Math.floor(base * 0.06);
  }
  if (base <= 50_000_000) {
    return Math.floor(840_000 + (base - 14_000_000) * 0.15);
  }
  if (base <= 88_000_000) {
    return Math.floor(6_240_000 + (base - 50_000_000) * 0.24);
  }
  if (base <= 150_000_000) {
    return Math.floor(15_360_000 + (base - 88_000_000) * 0.35);
  }
  if (base <= 300_000_000) {
    return Math.floor(37_060_000 + (base - 150_000_000) * 0.38);
  }
  if (base <= 500_000_000) {
    return Math.floor(94_060_000 + (base - 300_000_000) * 0.4);
  }
  return Math.floor(174_060_000 + (base - 500_000_000) * 0.42);
}

/** 근로소득세액공제 — 산출세액 55% (과세표준 1,200만 이하 단순 적용) */
export function earnedIncomeTaxCredit(calculatedTax: number): number {
  const tax = Math.max(0, Math.floor(calculatedTax));
  return Math.floor(tax * 0.55);
}

export function standardTaxCreditAmount(attributionYear: number): number {
  // 소득세법 시행령 표준세액공제 — 2024~2025 실무 13만, NTS FAQ 구 12만; 2025 귀속 13만 적용
  if (attributionYear >= 2025) return 130_000;
  return 120_000;
}

const BASIC_DEDUCTION_PER_PERSON = 1_500_000;

export type MidtermResignationInput = {
  ytdTaxableSalary: number;
  ytdWithholdingTax: number;
  ytdLocalTax: number;
  dependentFamilyCount: number;
  childrenUnder20Count: number;
  attributionYear: number;
};

export type MidtermResignationResult = {
  employmentIncomeDeduction: number;
  earnedIncomeAmount: number;
  personalDeduction: number;
  taxBase: number;
  calculatedTax: number;
  earnedIncomeTaxCredit: number;
  childTaxCredit: number;
  standardTaxCredit: number;
  determinedTax: number;
  determinedLocalTax: number;
  /** A02 (6) — 음수=환급 */
  adjustmentWithholdingTax: number;
  /** A02 지방세 조정 — 음수=환급 */
  adjustmentLocalTax: number;
};

/**
 * 중도퇴사 약식 연말정산 (공제신고서 미제출).
 * NTS FAQ: 근로소득공제, 기본공제, 표준세액공제, 근로소득세액공제, 자녀세액공제.
 */
export function calculateMidtermResignationSettlement(
  input: MidtermResignationInput,
): MidtermResignationResult {
  const ytdTaxable = Math.max(0, Math.floor(input.ytdTaxableSalary));
  const ytdWithheld = Math.max(0, Math.floor(input.ytdWithholdingTax));
  const ytdLocalWithheld = Math.max(0, Math.floor(input.ytdLocalTax));

  const empDeduction = employmentIncomeDeduction(ytdTaxable);
  const earnedIncomeAmount = Math.max(0, ytdTaxable - empDeduction);

  const familyCount = Math.min(11, Math.max(1, Math.floor(input.dependentFamilyCount)));
  const personalDeduction = BASIC_DEDUCTION_PER_PERSON * familyCount;
  const taxBase = Math.max(0, earnedIncomeAmount - personalDeduction);

  const calculatedTax = incomeTaxOnBase(taxBase);
  const earnedCredit = earnedIncomeTaxCredit(calculatedTax);
  const childCredit = childTaxCreditAmount(
    input.childrenUnder20Count,
    input.attributionYear,
  );
  const standardCredit = standardTaxCreditAmount(input.attributionYear);

  const taxAfterEarnedCredit = Math.max(0, calculatedTax - earnedCredit);
  const determinedTax = Math.max(
    0,
    taxAfterEarnedCredit - childCredit - standardCredit,
  );
  const determinedLocalTax = Math.round(determinedTax * 0.1);

  const adjustmentWithholdingTax = determinedTax - ytdWithheld;
  const adjustmentLocalTax = determinedLocalTax - ytdLocalWithheld;

  return {
    employmentIncomeDeduction: empDeduction,
    earnedIncomeAmount,
    personalDeduction,
    taxBase,
    calculatedTax,
    earnedIncomeTaxCredit: earnedCredit,
    childTaxCredit: childCredit,
    standardTaxCredit: standardCredit,
    determinedTax,
    determinedLocalTax,
    adjustmentWithholdingTax,
    adjustmentLocalTax,
  };
}
