import { calcBusinessIncomeWithholding } from './business-income-withholding.util';

describe('calcBusinessIncomeWithholding', () => {
  it('100만원 → 3만 + 3천 = 3.3만', () => {
    expect(calcBusinessIncomeWithholding(1_000_000)).toBe(33_000);
  });

  it('소득세·지방세 각각 원 단위 절사', () => {
    expect(calcBusinessIncomeWithholding(1_000_001)).toBe(33_000);
  });
});
