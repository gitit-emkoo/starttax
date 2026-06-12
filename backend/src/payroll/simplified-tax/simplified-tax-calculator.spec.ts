import { calculateSimplifiedWithholdingTax } from './simplified-tax-calculator';

describe('calculateSimplifiedWithholdingTax (국세청 간이세액표)', () => {
  it('이영희 픽스처 — 2,500,000 · 가족 1 · 2026-05', () => {
    const r = calculateSimplifiedWithholdingTax({
      taxableSalary: 2_500_000,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2026,
      attributionMonth: 5,
    });
    expect(r.withholdingTax).toBe(35_600);
    expect(r.localTax).toBe(3_560);
    expect(r.taxTableVersion).toBe('2026-03-01');
  });

  it('대표 픽스처 — 5,000,000 · 가족 1 · 2026-05', () => {
    const r = calculateSimplifiedWithholdingTax({
      taxableSalary: 5_000_000,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2026,
      attributionMonth: 5,
    });
    expect(r.withholdingTax).toBe(335_470);
    expect(r.localTax).toBe(33_547);
  });

  it('3,000,000 · 공제 1명', () => {
    const r = calculateSimplifiedWithholdingTax({
      taxableSalary: 3_000_000,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2026,
      attributionMonth: 5,
    });
    expect(r.withholdingTax).toBe(74_350);
  });

  it('3,000,000 · 공제 2명', () => {
    const r = calculateSimplifiedWithholdingTax({
      taxableSalary: 3_000_000,
      dependentFamilyCount: 2,
      childrenUnder20Count: 0,
      attributionYear: 2026,
      attributionMonth: 5,
    });
    expect(r.withholdingTax).toBe(56_850);
  });

  it('4,000,000 · 공제 1명', () => {
    const r = calculateSimplifiedWithholdingTax({
      taxableSalary: 4_000_000,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2026,
      attributionMonth: 5,
    });
    expect(r.withholdingTax).toBe(195_960);
  });

  it('자녀 1명 세액공제 (2026)', () => {
    const r = calculateSimplifiedWithholdingTax({
      taxableSalary: 3_000_000,
      dependentFamilyCount: 1,
      childrenUnder20Count: 1,
      attributionYear: 2026,
      attributionMonth: 5,
    });
    expect(r.withholdingTax).toBe(74_350 - 20_830);
    expect(r.localTax).toBe(Math.round((74_350 - 20_830) * 0.1));
  });

  it('과세급여 106만 미만은 0', () => {
    const r = calculateSimplifiedWithholdingTax({
      taxableSalary: 1_000_000,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2026,
      attributionMonth: 5,
    });
    expect(r.withholdingTax).toBe(0);
  });

  it('과세급여 106만 경계 — 1,040원', () => {
    const r = calculateSimplifiedWithholdingTax({
      taxableSalary: 1_060_000,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2026,
      attributionMonth: 5,
    });
    expect(r.withholdingTax).toBe(1_040);
  });

  it('2026-02는 2024-03 표 버전', () => {
    const r = calculateSimplifiedWithholdingTax({
      taxableSalary: 2_500_000,
      dependentFamilyCount: 1,
      childrenUnder20Count: 0,
      attributionYear: 2026,
      attributionMonth: 2,
    });
    expect(r.taxTableVersion).toBe('2024-03-01');
    expect(r.withholdingTax).toBe(35_600);
  });
});
