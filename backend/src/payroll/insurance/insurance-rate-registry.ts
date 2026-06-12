import {
  RATES_2024_REFERENCE,
  RATES_2026_H1,
  RATES_2026_H2,
  type InsuranceRateBundle,
} from './insurance-rates.data';

export type { InsuranceRateBundle };

export function resolveInsuranceRates(
  year: number,
  month: number,
): InsuranceRateBundle {
  if (year < 2026) {
    return RATES_2024_REFERENCE;
  }
  if (year === 2026 && month >= 7) {
    return RATES_2026_H2;
  }
  return RATES_2026_H1;
}
