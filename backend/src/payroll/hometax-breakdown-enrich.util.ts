import {
  HometaxBreakdown,
  HometaxA01Block,
  HometaxA02Block,
  HometaxA10Block,
} from './hometax-breakdown.types';
import { computeHometaxPaymentColumns } from './hometax-payment-columns.util';

function hasPaymentColumns(block: {
  monthlyRefundOffset?: number;
  netTax?: number;
}): boolean {
  return (
    typeof block.monthlyRefundOffset === 'number' &&
    typeof block.netTax === 'number'
  );
}

/** C-1 저장분·레거시 JSON에 (9)(10)·payment 블록을 보강 */
export function enrichHometaxBreakdown(
  raw: HometaxBreakdown | null | undefined,
  fallback: {
    employeeCount: number;
    totalGross: number;
    withholdingTax: number;
    localTax: number;
  },
): HometaxBreakdown {
  const a01Base: HometaxA01Block = raw?.a01
    ? {
        employeeCount: raw.a01.employeeCount,
        totalGross: raw.a01.totalGross,
        withholdingTax: raw.a01.withholdingTax,
        localTax: raw.a01.localTax,
        monthlyRefundOffset: raw.a01.monthlyRefundOffset ?? 0,
        netTax: raw.a01.netTax ?? raw.a01.withholdingTax,
        localMonthlyRefundOffset: raw.a01.localMonthlyRefundOffset ?? 0,
        localNetTax: raw.a01.localNetTax ?? raw.a01.localTax,
      }
    : {
        employeeCount: fallback.employeeCount,
        totalGross: fallback.totalGross,
        withholdingTax: fallback.withholdingTax,
        localTax: fallback.localTax,
        monthlyRefundOffset: 0,
        netTax: fallback.withholdingTax,
        localMonthlyRefundOffset: 0,
        localNetTax: fallback.localTax,
      };

  const a02Base: HometaxA02Block = raw?.a02
    ? {
        employeeCount: raw.a02.employeeCount,
        totalGross: raw.a02.totalGross,
        withholdingTax: raw.a02.withholdingTax,
        localTax: raw.a02.localTax,
        monthlyRefundOffset: raw.a02.monthlyRefundOffset ?? 0,
        netTax: raw.a02.netTax ?? raw.a02.withholdingTax,
        localMonthlyRefundOffset: raw.a02.localMonthlyRefundOffset ?? 0,
        localNetTax: raw.a02.localNetTax ?? raw.a02.localTax,
        lines: raw.a02.lines ?? [],
      }
    : {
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
    hasPaymentColumns(a01Base) &&
    hasPaymentColumns(a02Base) &&
    raw.a10 &&
    hasPaymentColumns(raw.a10)
  ) {
    return {
      a01: a01Base,
      a02: a02Base,
      a10: raw.a10 as HometaxA10Block,
      payment: raw.payment,
    };
  }

  const cols = computeHometaxPaymentColumns({
    a01WithholdingTax: a01Base.withholdingTax,
    a01LocalTax: a01Base.localTax,
    a02WithholdingTax: a02Base.withholdingTax,
    a02LocalTax: a02Base.localTax,
  });

  return {
    a01: {
      ...a01Base,
      monthlyRefundOffset: cols.a01.monthlyRefundOffset,
      netTax: cols.a01.netTax,
      localMonthlyRefundOffset: cols.a01.localMonthlyRefundOffset,
      localNetTax: cols.a01.localNetTax,
    },
    a02: {
      ...a02Base,
      monthlyRefundOffset: cols.a02.monthlyRefundOffset,
      netTax: cols.a02.netTax,
      localMonthlyRefundOffset: cols.a02.localMonthlyRefundOffset,
      localNetTax: cols.a02.localNetTax,
    },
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
