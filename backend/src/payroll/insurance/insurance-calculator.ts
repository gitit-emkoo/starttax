import { InsuranceEnrolled } from '@prisma/client';
import {
  resolveInsuranceRates,
  type InsuranceRateBundle,
} from './insurance-rate-registry';

export type InsuranceCalculationInput = {
  insuranceBaseSalary: number;
  insuranceEnrolled: InsuranceEnrolled;
  workersCompRate: number;
  attributionYear: number;
  attributionMonth: number;
  rates?: InsuranceRateBundle;
};

export type InsuranceCalculationResult = {
  insuranceBaseSalary: number;
  nationalPensionEmployee: number;
  healthInsuranceEmployee: number;
  longTermCareEmployee: number;
  employmentInsuranceEmployee: number;
  insuranceEmployeeTotal: number;
  nationalPensionEmployer: number;
  healthInsuranceEmployer: number;
  longTermCareEmployer: number;
  employmentInsuranceEmployer: number;
  workersCompEmployer: number;
  insuranceEmployerTotal: number;
  insuranceRateVersion: string;
};

function clampNationalPensionBase(
  base: number,
  rates: InsuranceRateBundle,
): number {
  const normalized = Math.max(0, Math.floor(base));
  return Math.min(
    rates.nationalPensionMax,
    Math.max(rates.nationalPensionMin, normalized),
  );
}

function premium(base: number, rate: number): number {
  return Math.floor(Math.max(0, base) * rate);
}

export function calculateInsurancePremiums(
  input: InsuranceCalculationInput,
): InsuranceCalculationResult {
  const rates =
    input.rates ??
    resolveInsuranceRates(input.attributionYear, input.attributionMonth);

  const empty: InsuranceCalculationResult = {
    insuranceBaseSalary: Math.max(0, Math.floor(input.insuranceBaseSalary)),
    nationalPensionEmployee: 0,
    healthInsuranceEmployee: 0,
    longTermCareEmployee: 0,
    employmentInsuranceEmployee: 0,
    insuranceEmployeeTotal: 0,
    nationalPensionEmployer: 0,
    healthInsuranceEmployer: 0,
    longTermCareEmployer: 0,
    employmentInsuranceEmployer: 0,
    workersCompEmployer: 0,
    insuranceEmployerTotal: 0,
    insuranceRateVersion: rates.version,
  };

  if (input.insuranceEnrolled === InsuranceEnrolled.NONE) {
    return empty;
  }

  const baseSalary = Math.max(0, Math.floor(input.insuranceBaseSalary));
  const npBase = clampNationalPensionBase(baseSalary, rates);
  const healthBase = baseSalary;

  const nationalPensionEmployee = premium(
    npBase,
    rates.nationalPensionEmployeeRate,
  );
  const nationalPensionEmployer = premium(
    npBase,
    rates.nationalPensionEmployerRate,
  );

  const healthInsuranceEmployee = premium(
    healthBase,
    rates.healthEmployeeRate,
  );
  const healthInsuranceEmployer = premium(
    healthBase,
    rates.healthEmployerRate,
  );

  const longTermCareEmployee = premium(
    healthInsuranceEmployee,
    rates.longTermCareRateOnHealth,
  );
  const longTermCareEmployer = premium(
    healthInsuranceEmployer,
    rates.longTermCareRateOnHealth,
  );

  let employmentInsuranceEmployee = 0;
  let employmentInsuranceEmployer = 0;
  if (input.insuranceEnrolled === InsuranceEnrolled.EMPLOYEE) {
    employmentInsuranceEmployee = premium(
      healthBase,
      rates.employmentEmployeeRate,
    );
    employmentInsuranceEmployer = premium(
      healthBase,
      rates.employmentEmployerRate,
    );
  }

  const workersCompEmployer =
    input.insuranceEnrolled === InsuranceEnrolled.EMPLOYEE
      ? premium(healthBase, Math.max(0, input.workersCompRate))
      : 0;

  const insuranceEmployeeTotal =
    nationalPensionEmployee +
    healthInsuranceEmployee +
    longTermCareEmployee +
    employmentInsuranceEmployee;

  const insuranceEmployerTotal =
    nationalPensionEmployer +
    healthInsuranceEmployer +
    longTermCareEmployer +
    employmentInsuranceEmployer +
    workersCompEmployer;

  return {
    insuranceBaseSalary: baseSalary,
    nationalPensionEmployee,
    healthInsuranceEmployee,
    longTermCareEmployee,
    employmentInsuranceEmployee,
    insuranceEmployeeTotal,
    nationalPensionEmployer,
    healthInsuranceEmployer,
    longTermCareEmployer,
    employmentInsuranceEmployer,
    workersCompEmployer,
    insuranceEmployerTotal,
    insuranceRateVersion: rates.version,
  };
}

export function calculateNetPay(input: {
  grossSalary: number;
  insuranceEmployeeTotal: number;
  withholdingTax: number;
  localTax: number;
}): number {
  return Math.max(
    0,
    Math.floor(input.grossSalary) -
      Math.floor(input.insuranceEmployeeTotal) -
      Math.floor(input.withholdingTax) -
      Math.floor(input.localTax),
  );
}
