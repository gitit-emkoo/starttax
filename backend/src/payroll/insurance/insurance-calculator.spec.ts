import { InsuranceEnrolled } from '@prisma/client';
import {
  calculateInsurancePremiums,
  calculateNetPay,
} from './insurance-calculator';
import { RATES_2024_REFERENCE, RATES_2026_H1 } from './insurance-rates.data';

describe('calculateInsurancePremiums', () => {
  it('대표 — 고용·산재 없음 (KWCC 구조)', () => {
    const r = calculateInsurancePremiums({
      insuranceBaseSalary: 577_200,
      insuranceEnrolled: InsuranceEnrolled.REPRESENTATIVE,
      workersCompRate: 0.00903,
      attributionYear: 2024,
      attributionMonth: 3,
      rates: RATES_2024_REFERENCE,
    });
    expect(r.employmentInsuranceEmployee).toBe(0);
    expect(r.workersCompEmployer).toBe(0);
    expect(r.insuranceEmployeeTotal).toBeGreaterThan(0);
  });

  it('직원 — 고용·산재(회사) 있음', () => {
    const r = calculateInsurancePremiums({
      insuranceBaseSalary: 577_200,
      insuranceEnrolled: InsuranceEnrolled.EMPLOYEE,
      workersCompRate: 0.00903,
      attributionYear: 2024,
      attributionMonth: 3,
      rates: RATES_2024_REFERENCE,
    });
    expect(r.employmentInsuranceEmployee).toBeGreaterThan(0);
    expect(r.workersCompEmployer).toBeGreaterThan(0);
    expect(r.insuranceEmployeeTotal).toBeGreaterThan(
      calculateInsurancePremiums({
        insuranceBaseSalary: 577_200,
        insuranceEnrolled: InsuranceEnrolled.REPRESENTATIVE,
        workersCompRate: 0.00903,
        attributionYear: 2024,
        attributionMonth: 3,
        rates: RATES_2024_REFERENCE,
      }).insuranceEmployeeTotal,
    );
  });

  it('NONE — 전부 0', () => {
    const r = calculateInsurancePremiums({
      insuranceBaseSalary: 577_200,
      insuranceEnrolled: InsuranceEnrolled.NONE,
      workersCompRate: 0.01,
      attributionYear: 2026,
      attributionMonth: 5,
    });
    expect(r.insuranceEmployeeTotal).toBe(0);
    expect(r.insuranceEmployerTotal).toBe(0);
  });

  it('실지급 — KWCC 대표 528,140', () => {
    const ins = calculateInsurancePremiums({
      insuranceBaseSalary: 577_200,
      insuranceEnrolled: InsuranceEnrolled.REPRESENTATIVE,
      workersCompRate: 0,
      attributionYear: 2024,
      attributionMonth: 3,
      rates: RATES_2024_REFERENCE,
    });
    const net = calculateNetPay({
      grossSalary: 577_200,
      insuranceEmployeeTotal: ins.insuranceEmployeeTotal,
      withholdingTax: 0,
      localTax: 0,
    });
    expect(ins.insuranceEmployeeTotal).toBe(49_060);
    expect(net).toBe(528_140);
  });

  it('실지급 — KWCC 직원 660,450', () => {
    const ins = calculateInsurancePremiums({
      insuranceBaseSalary: 577_200,
      insuranceEnrolled: InsuranceEnrolled.EMPLOYEE,
      workersCompRate: 0.00903,
      attributionYear: 2024,
      attributionMonth: 3,
      rates: RATES_2024_REFERENCE,
    });
    const net = calculateNetPay({
      grossSalary: 714_700,
      insuranceEmployeeTotal: ins.insuranceEmployeeTotal,
      withholdingTax: 0,
      localTax: 0,
    });
    expect(ins.insuranceEmployeeTotal).toBe(54_250);
    expect(net).toBe(660_450);
  });

  it('2026 H1 요율 버전', () => {
    const r = calculateInsurancePremiums({
      insuranceBaseSalary: 3_000_000,
      insuranceEnrolled: InsuranceEnrolled.EMPLOYEE,
      workersCompRate: 0.009,
      attributionYear: 2026,
      attributionMonth: 5,
      rates: RATES_2026_H1,
    });
    expect(r.insuranceRateVersion).toBe('2026-H1');
    expect(r.nationalPensionEmployee).toBe(142_500);
  });
});
