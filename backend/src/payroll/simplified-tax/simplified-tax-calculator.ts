import { childTaxCreditAmount } from './child-tax-credit';
import {
  lookupBaseTaxFromTable,
  resolveTaxTable,
} from './tax-table-registry';

export type SimplifiedTaxInput = {
  taxableSalary: number;
  dependentFamilyCount: number;
  childrenUnder20Count: number;
  attributionYear: number;
  /** 귀속월 (1~12). 미지정 시 1월 표 버전 사용 */
  attributionMonth?: number;
};

export type SimplifiedTaxResult = {
  baseWithholdingTax: number;
  childTaxCredit: number;
  withholdingTax: number;
  localTax: number;
  taxTableVersion: string;
};

export function calculateSimplifiedWithholdingTax(
  input: SimplifiedTaxInput,
): SimplifiedTaxResult {
  const taxableSalary = Math.max(0, Math.floor(input.taxableSalary));
  const month = input.attributionMonth ?? 1;
  const table = resolveTaxTable(input.attributionYear, month);
  const baseWithholdingTax = lookupBaseTaxFromTable(
    taxableSalary,
    input.dependentFamilyCount,
    table,
  );
  const childTaxCredit = childTaxCreditAmount(
    input.childrenUnder20Count,
    input.attributionYear,
  );
  const withholdingTax = Math.max(0, baseWithholdingTax - childTaxCredit);
  const localTax = Math.round(withholdingTax * 0.1);

  return {
    baseWithholdingTax,
    childTaxCredit,
    withholdingTax,
    localTax,
    taxTableVersion: table.version,
  };
}

export function calculateTaxableSalary(
  grossSalary: number,
  nonTaxableAmount: number,
): number {
  return Math.max(0, Math.floor(grossSalary) - Math.max(0, Math.floor(nonTaxableAmount)));
}
