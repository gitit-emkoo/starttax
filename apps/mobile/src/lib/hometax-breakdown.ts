import type {
  HometaxBreakdown,
  HometaxIncomeBlock,
  WithholdingTaxFilingData,
} from '@/api/endpoints/withholding';

function applyIncomeRefundOffset(
  positiveCollected: number,
  negativeCollected: number,
) {
  const refundCredit = Math.max(0, -negativeCollected);
  const monthlyRefundOffset = Math.min(positiveCollected, refundCredit);
  return {
    monthlyRefundOffset,
    positiveNet: positiveCollected - monthlyRefundOffset,
    negativeNet: negativeCollected + monthlyRefundOffset,
  };
}

function computePaymentColumns(input: {
  a01WithholdingTax: number;
  a01LocalTax: number;
  a02WithholdingTax: number;
  a02LocalTax: number;
}) {
  const income = applyIncomeRefundOffset(
    Math.max(0, input.a01WithholdingTax),
    input.a02WithholdingTax,
  );
  const local = applyIncomeRefundOffset(
    Math.max(0, input.a01LocalTax),
    input.a02LocalTax,
  );

  const a10Net = income.positiveNet + income.negativeNet;
  const a10LocalNet = local.positiveNet + local.negativeNet;

  return {
    a01: {
      monthlyRefundOffset: income.monthlyRefundOffset,
      netTax: income.positiveNet,
      localMonthlyRefundOffset: local.monthlyRefundOffset,
      localNetTax: local.positiveNet,
    },
    a02: {
      monthlyRefundOffset: 0,
      netTax: income.negativeNet,
      localMonthlyRefundOffset: 0,
      localNetTax: local.negativeNet,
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

function hasNetColumns(block: HometaxIncomeBlock): boolean {
  return (
    typeof block.monthlyRefundOffset === 'number' &&
    typeof block.netTax === 'number'
  );
}

/** API·C-1 JSON 모두 (9)(10)·payment 보강 */
export function normalizeHometaxBreakdown(
  filing: WithholdingTaxFilingData,
): HometaxBreakdown {
  const raw = filing.hometaxBreakdown;
  const a01 = raw?.a01 ?? {
    employeeCount: filing.employeeCount,
    totalGross: filing.totalGross,
    withholdingTax: filing.withholdingTax,
    localTax: filing.localTax,
    monthlyRefundOffset: 0,
    netTax: filing.withholdingTax,
    localMonthlyRefundOffset: 0,
    localNetTax: filing.localTax,
  };
  const a02 = raw?.a02 ?? {
    employeeCount: 0,
    totalGross: 0,
    withholdingTax: 0,
    localTax: 0,
    monthlyRefundOffset: 0,
    netTax: 0,
    localMonthlyRefundOffset: 0,
    localNetTax: 0,
    lines: [],
  };

  if (
    raw?.payment &&
    hasNetColumns(a01) &&
    hasNetColumns(a02) &&
    raw.a10 &&
    hasNetColumns(raw.a10)
  ) {
    return {
      a01,
      a02,
      a10: raw.a10,
      payment: raw.payment,
    };
  }

  const cols = computePaymentColumns({
    a01WithholdingTax: a01.withholdingTax,
    a01LocalTax: a01.localTax,
    a02WithholdingTax: a02.withholdingTax,
    a02LocalTax: a02.localTax,
  });

  return {
    a01: { ...a01, ...cols.a01 },
    a02: { ...a02, ...cols.a02 },
    a10: {
      withholdingTax: cols.a10.collectedTax,
      monthlyRefundOffset: cols.a10.monthlyRefundOffset,
      netTax: cols.a10.netTax,
      localTax: cols.a10.localCollectedTax,
      localMonthlyRefundOffset: cols.a10.localMonthlyRefundOffset,
      localNetTax: cols.a10.localNetTax,
    },
    payment: cols.payment,
  };
}
