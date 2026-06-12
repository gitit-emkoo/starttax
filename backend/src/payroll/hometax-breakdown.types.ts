export type HometaxA01Block = {
  employeeCount: number;
  totalGross: number;
  /** (6) 징수세액 */
  withholdingTax: number;
  /** (9) 당월조정환급세액 */
  monthlyRefundOffset: number;
  /** (10) 납부세액 */
  netTax: number;
  /** (6) 지방 징수 */
  localTax: number;
  localMonthlyRefundOffset: number;
  localNetTax: number;
};

export type HometaxA02Line = {
  employeeId: string;
  employeeName: string;
  ytdGross: number;
  ytdTaxable: number;
  ytdWithheld: number;
  ytdLocalWithheld: number;
  determinedTax: number;
  determinedLocalTax: number;
  adjustmentTax: number;
  adjustmentLocalTax: number;
};

export type HometaxA02Block = {
  employeeCount: number;
  totalGross: number;
  /** (6) 징수세액 — 음수=환급 조정 */
  withholdingTax: number;
  monthlyRefundOffset: number;
  netTax: number;
  localTax: number;
  localMonthlyRefundOffset: number;
  localNetTax: number;
  lines: HometaxA02Line[];
};

export type HometaxA10Block = {
  /** (6) 가감 징수 */
  withholdingTax: number;
  monthlyRefundOffset: number;
  netTax: number;
  localTax: number;
  localMonthlyRefundOffset: number;
  localNetTax: number;
};

export type HometaxPaymentSummary = {
  /** 5단 ⑩ 납부 소득세 */
  incomeTaxDue: number;
  /** (15) 일반환급 소득세 */
  generalRefundTax: number;
  localTaxDue: number;
  generalRefundLocalTax: number;
};

export type HometaxBreakdown = {
  a01: HometaxA01Block;
  a02: HometaxA02Block;
  a10: HometaxA10Block;
  payment: HometaxPaymentSummary;
};
