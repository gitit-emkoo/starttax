/** docs/12 — 금액 threshold (원) */
export const MEAL_AMOUNT_THRESHOLD = 50_000;
export const CAFE_AMOUNT_THRESHOLD = 30_000;
export const MART_CONVENIENCE_AMOUNT_THRESHOLD = 100_000;

export function isOverMealThreshold(amount: number): boolean {
  return amount > MEAL_AMOUNT_THRESHOLD;
}

export function isOverCafeThreshold(amount: number): boolean {
  return amount > CAFE_AMOUNT_THRESHOLD;
}

export function isOverMartThreshold(amount: number): boolean {
  return amount > MART_CONVENIENCE_AMOUNT_THRESHOLD;
}
