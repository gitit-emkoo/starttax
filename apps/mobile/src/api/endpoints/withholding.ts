import { apiRequest } from '../client';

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

export type HometaxIncomeBlock = {
  employeeCount?: number;
  totalGross?: number;
  withholdingTax: number;
  monthlyRefundOffset: number;
  netTax: number;
  localTax: number;
  localMonthlyRefundOffset: number;
  localNetTax: number;
};

export type HometaxBreakdown = {
  a01: HometaxIncomeBlock & {
    employeeCount: number;
    totalGross: number;
  };
  a02: HometaxIncomeBlock & {
    employeeCount: number;
    totalGross: number;
    lines: HometaxA02Line[];
  };
  a10: HometaxIncomeBlock;
  payment: {
    incomeTaxDue: number;
    generalRefundTax: number;
    localTaxDue: number;
    generalRefundLocalTax: number;
  };
};

export type WithholdingTaxFilingData = {
  year: number;
  month: number;
  monthKey: string;
  attributionLabel: string;
  employeeCount: number;
  totalGross: number;
  totalNonTaxable: number;
  totalTaxable: number;
  withholdingTax: number;
  localTax: number;
  totalPayment: number;
  taxTableVersion: string;
  status: 'DRAFT' | 'READY' | 'FILED';
  confirmedAt: string | null;
  filedAt: string | null;
  hometaxBreakdown: HometaxBreakdown;
  hometaxGuideMessage: string;
};

export function postWithholdingTaxFiled(
  year: number,
  month: number,
): Promise<WithholdingTaxFilingData> {
  return apiRequest<WithholdingTaxFilingData>(
    `/withholding-tax/${year}/${month}/filed`,
    { method: 'POST' },
  );
}

export function getWithholdingTaxFiling(
  year: number,
  month: number,
): Promise<WithholdingTaxFilingData> {
  return apiRequest<WithholdingTaxFilingData>(
    `/withholding-tax/${year}/${month}`,
  );
}
