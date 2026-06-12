import {
  lookupBaseTaxFromTable,
  resolveTaxTable,
} from './tax-table-registry';

describe('tax-table-registry', () => {
  it('귀속연월별 표 버전', () => {
    expect(resolveTaxTable(2026, 2).version).toBe('2024-03-01');
    expect(resolveTaxTable(2026, 3).version).toBe('2026-03-01');
    expect(resolveTaxTable(2025, 12).version).toBe('2024-03-01');
  });

  it('천원 구간 lookup — 2,504,999원은 2500천 구간', () => {
    const table = resolveTaxTable(2026, 5);
    expect(lookupBaseTaxFromTable(2_504_999, 1, table)).toBe(35_600);
    expect(lookupBaseTaxFromTable(2_510_000, 1, table)).toBe(35_940);
  });

  it('표 상한 초과 — 마지막 구간 적용', () => {
    const table = resolveTaxTable(2026, 5);
    const lastMin = table.rows[table.rows.length - 1]![0] * 1000;
    expect(lookupBaseTaxFromTable(lastMin, 1, table)).toBeGreaterThan(0);
    expect(lookupBaseTaxFromTable(lastMin + 500_000, 1, table)).toBe(
      lookupBaseTaxFromTable(lastMin, 1, table),
    );
  });
});
