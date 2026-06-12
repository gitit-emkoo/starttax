/** docs/17 — 합계금액 기준 10% VAT 역산 (원 단위, deterministic) */

export interface VatSplitResult {
  totalAmount: number;
  supplyAmount: number;
  vatAmount: number;
}

export function splitVatFromTotal(
  totalAmount: number,
  explicitVatAmount?: number | null,
): VatSplitResult {
  const total = Math.round(totalAmount);
  if (total <= 0) {
    throw new Error('합계금액은 0보다 커야 합니다.');
  }

  if (explicitVatAmount != null) {
    const vat = Math.round(explicitVatAmount);
    const supply = total - vat;
    if (supply < 0 || supply + vat !== total) {
      throw new Error('VAT_SUM_MISMATCH');
    }
    return { totalAmount: total, supplyAmount: supply, vatAmount: vat };
  }

  const supplyAmount = Math.round(total / 1.1);
  const vatAmount = total - supplyAmount;
  if (supplyAmount + vatAmount !== total) {
    throw new Error('VAT_SUM_MISMATCH');
  }
  return { totalAmount: total, supplyAmount, vatAmount };
}
