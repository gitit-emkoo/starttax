/** 국세청 고시 — 8세 이상 20세 이하 자녀 세액공제 (docs/23 §6) */

export function childTaxCreditAmount(
  childrenUnder20Count: number,
  attributionYear: number,
): number {
  const n = Math.max(0, Math.floor(childrenUnder20Count));
  if (n === 0) return 0;

  if (attributionYear >= 2026) {
    if (n === 1) return 20_830;
    if (n === 2) return 45_830;
    if (n === 3) return 79_160;
    return 79_160 + (n - 3) * 33_330;
  }

  if (n === 1) return 12_500;
  if (n === 2) return 29_160;
  return 29_160 + (n - 2) * 25_000;
}
