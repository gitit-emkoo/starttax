/**
 * 홈택스 (6)(9)(10) · 5~6단 납부/환급 (C-2).
 * A02 (6) 음수 환급은 A01 (9) 당월조정환급으로 상계 후 잔액이 (15) 일반환급.
 */

export type HometaxRowPaymentColumns = {
  /** (6) 징수세액 */
  collectedTax: number;
  /** (9) 당월조정환급세액 */
  monthlyRefundOffset: number;
  /** (10) 납부세액 */
  netTax: number;
};

export type HometaxPaymentSummary = {
  /** 5단 ⑩ 소득세 납부액 */
  incomeTaxDue: number;
  /** 환급세액 조정 (15) 일반환급 — 전월이월 없을 때 순 환급 */
  generalRefundTax: number;
  /** 5단 지방 납부 (위택스) */
  localTaxDue: number;
  /** (15) 지방 일반환급 */
  generalRefundLocalTax: number;
};

export type HometaxPaymentColumnsResult = {
  a01: HometaxRowPaymentColumns & {
    localCollectedTax: number;
    localMonthlyRefundOffset: number;
    localNetTax: number;
  };
  a02: HometaxRowPaymentColumns & {
    localCollectedTax: number;
    localMonthlyRefundOffset: number;
    localNetTax: number;
  };
  a10: HometaxRowPaymentColumns & {
    localCollectedTax: number;
    localMonthlyRefundOffset: number;
    localNetTax: number;
  };
  payment: HometaxPaymentSummary;
};

function applyIncomeRefundOffset(
  positiveCollected: number,
  negativeCollected: number,
): { monthlyRefundOffset: number; positiveNet: number; negativeNet: number } {
  const refundCredit = Math.max(0, -negativeCollected);
  const monthlyRefundOffset = Math.min(positiveCollected, refundCredit);
  return {
    monthlyRefundOffset,
    positiveNet: positiveCollected - monthlyRefundOffset,
    negativeNet: negativeCollected + monthlyRefundOffset,
  };
}

export function computeHometaxPaymentColumns(input: {
  a01WithholdingTax: number;
  a01LocalTax: number;
  a02WithholdingTax: number;
  a02LocalTax: number;
}): HometaxPaymentColumnsResult {
  const income = applyIncomeRefundOffset(
    Math.max(0, input.a01WithholdingTax),
    input.a02WithholdingTax,
  );
  const local = applyIncomeRefundOffset(
    Math.max(0, input.a01LocalTax),
    input.a02LocalTax,
  );

  const a01Net = income.positiveNet;
  const a02Net = income.negativeNet;
  const a01LocalNet = local.positiveNet;
  const a02LocalNet = local.negativeNet;

  const a10Net = a01Net + a02Net;
  const a10LocalNet = a01LocalNet + a02LocalNet;

  return {
    a01: {
      collectedTax: input.a01WithholdingTax,
      monthlyRefundOffset: income.monthlyRefundOffset,
      netTax: a01Net,
      localCollectedTax: input.a01LocalTax,
      localMonthlyRefundOffset: local.monthlyRefundOffset,
      localNetTax: a01LocalNet,
    },
    a02: {
      collectedTax: input.a02WithholdingTax,
      monthlyRefundOffset: 0,
      netTax: a02Net,
      localCollectedTax: input.a02LocalTax,
      localMonthlyRefundOffset: 0,
      localNetTax: a02LocalNet,
    },
    a10: {
      collectedTax: input.a01WithholdingTax + input.a02WithholdingTax,
      monthlyRefundOffset: income.monthlyRefundOffset,
      netTax: a10Net,
      localCollectedTax: input.a01LocalTax + input.a02LocalTax,
      localMonthlyRefundOffset: local.monthlyRefundOffset,
      localNetTax: a10LocalNet,
    },
    payment: {
      incomeTaxDue: Math.max(0, a10Net),
      generalRefundTax: Math.max(0, -a10Net),
      localTaxDue: Math.max(0, a10LocalNet),
      generalRefundLocalTax: Math.max(0, -a10LocalNet),
    },
  };
}
