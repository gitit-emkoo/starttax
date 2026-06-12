/**
 * 4대보험 요율 (docs/28 · 국민·건강·고용 고시 기준).
 * 귀속월별 상·하한은 resolveInsuranceRates에서 분기.
 */

export type InsuranceRateBundle = {
  version: string;
  nationalPensionMin: number;
  nationalPensionMax: number;
  nationalPensionEmployeeRate: number;
  nationalPensionEmployerRate: number;
  healthEmployeeRate: number;
  healthEmployerRate: number;
  longTermCareRateOnHealth: number;
  employmentEmployeeRate: number;
  employmentEmployerRate: number;
};

/** 2026-01 ~ 2026-06 (국민 상한 637만) */
export const RATES_2026_H1: InsuranceRateBundle = {
  version: '2026-H1',
  nationalPensionMin: 400_000,
  nationalPensionMax: 6_370_000,
  nationalPensionEmployeeRate: 0.0475,
  nationalPensionEmployerRate: 0.0475,
  healthEmployeeRate: 0.03595,
  healthEmployerRate: 0.03595,
  longTermCareRateOnHealth: 0.1314,
  employmentEmployeeRate: 0.009,
  employmentEmployerRate: 0.0115,
};

/** 2026-07 ~ (국민 상한 659만 · 하한 41만) */
export const RATES_2026_H2: InsuranceRateBundle = {
  version: '2026-H2',
  nationalPensionMin: 410_000,
  nationalPensionMax: 6_590_000,
  nationalPensionEmployeeRate: 0.0475,
  nationalPensionEmployerRate: 0.0475,
  healthEmployeeRate: 0.03595,
  healthEmployerRate: 0.03595,
  longTermCareRateOnHealth: 0.1314,
  employmentEmployeeRate: 0.009,
  employmentEmployerRate: 0.0115,
};

/** KWCC 2024-03 대조·구조 검증용 (577,200원 기준 역산 요율) */
export const RATES_2024_REFERENCE: InsuranceRateBundle = {
  version: '2024-REF',
  nationalPensionMin: 400_000,
  nationalPensionMax: 6_370_000,
  nationalPensionEmployeeRate: 25_960 / 577_200,
  nationalPensionEmployerRate: 25_960 / 577_200,
  healthEmployeeRate: 20_460 / 577_200,
  healthEmployerRate: 20_460 / 577_200,
  longTermCareRateOnHealth: 2_640 / 20_460,
  employmentEmployeeRate: 5_190 / 577_200,
  employmentEmployerRate: 0.0115,
};
