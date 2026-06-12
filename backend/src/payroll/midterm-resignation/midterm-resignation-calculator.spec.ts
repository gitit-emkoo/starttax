import {
  calculateMidtermResignationSettlement,
  employmentIncomeDeduction,
  incomeTaxOnBase,
} from './midterm-resignation-calculator';

describe('employmentIncomeDeduction', () => {
  it('500만 이하 70%', () => {
    expect(employmentIncomeDeduction(4_000_000)).toBe(2_800_000);
  });

  it('5,000만 초과 구간', () => {
    expect(employmentIncomeDeduction(10_000_000)).toBe(
      3_500_000 + Math.floor(5_000_000 * 0.4),
    );
  });
});

describe('calculateMidtermResignationSettlement (약식 중도퇴사)', () => {
  it('YTD 과세 600만 · 1인 · 기납부 0 → 결정 0 · 조정 0', () => {
    const r = calculateMidtermResignationSettlement({
      ytdTaxableSalary: 6_000_000,
      ytdWithholdingTax: 0,
      ytdLocalTax: 0,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2025,
    });
    expect(r.employmentIncomeDeduction).toBe(3_900_000);
    expect(r.taxBase).toBe(600_000);
    expect(r.calculatedTax).toBe(incomeTaxOnBase(600_000));
    expect(r.determinedTax).toBe(0);
    expect(r.adjustmentWithholdingTax).toBe(0);
  });

  it('YTD 과세 3,600만 · 1인 · 기납부 50만 → 추가 납부 조정', () => {
    const r = calculateMidtermResignationSettlement({
      ytdTaxableSalary: 36_000_000,
      ytdWithholdingTax: 500_000,
      ytdLocalTax: 50_000,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2025,
    });
    expect(r.determinedTax).toBe(912_875);
    expect(r.determinedLocalTax).toBe(91_288);
    expect(r.adjustmentWithholdingTax).toBe(412_875);
    expect(r.adjustmentLocalTax).toBe(41_288);
  });

  it('자녀 세액공제 반영 (2025)', () => {
    const withoutChild = calculateMidtermResignationSettlement({
      ytdTaxableSalary: 36_000_000,
      ytdWithholdingTax: 0,
      ytdLocalTax: 0,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2025,
    });
    const withChild = calculateMidtermResignationSettlement({
      ytdTaxableSalary: 36_000_000,
      ytdWithholdingTax: 0,
      ytdLocalTax: 0,
      dependentFamilyCount: 1,
      childrenUnder20Count: 1,
      attributionYear: 2025,
    });
    expect(withChild.determinedTax).toBe(
      Math.max(0, withoutChild.determinedTax - 12_500),
    );
  });
});
