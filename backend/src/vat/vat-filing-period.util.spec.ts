import { VatFilingKind } from '@prisma/client';
import {
  buildFilingKey,
  formatVatPeriodRangeLabel,
  getVatFilingPeriodDefinition,
  resolveSeasonVatFiling,
  VAT_PROVISIONAL_ASSESSMENT_SUPPLY_THRESHOLD,
} from './vat-filing-period.util';

describe('vat-filing-period.util', () => {
  it('FINAL_H2 1월 신고는 전년 taxYear·다음해 1.25 기한', () => {
    const def = getVatFilingPeriodDefinition(VatFilingKind.FINAL_H2, 2025);
    expect(def.periodStart).toBe('2025-07-01');
    expect(def.periodEnd).toBe('2025-12-31');
    expect(def.dueDate).toBe('2026-01-25');
    expect(def.filingKey).toBe('2025-H2-FINAL');
    expect(def.displayLabel).toBe('2025년 제2기 확정 (과세 7~12월)');
    expect(def.periodRangeLabel).toBe('7~12월');
    expect(def.filingDueGuide).toBe('7~12월분 · 1월 확정 신고');
  });

  it('PROVISIONAL_H1 — 1~3월, 4.25 기한', () => {
    const def = getVatFilingPeriodDefinition(VatFilingKind.PROVISIONAL_H1, 2026);
    expect(def.periodStart).toBe('2026-01-01');
    expect(def.periodEnd).toBe('2026-03-31');
    expect(def.dueDate).toBe('2026-04-25');
    expect(buildFilingKey(2026, VatFilingKind.PROVISIONAL_H1)).toBe(
      '2026-H1-PROVISIONAL',
    );
  });

  it('FINAL_H1 — 1~6월 전체, 7.25 기한 (§3-2)', () => {
    const def = getVatFilingPeriodDefinition(VatFilingKind.FINAL_H1, 2026);
    expect(def.periodStart).toBe('2026-01-01');
    expect(def.periodEnd).toBe('2026-06-30');
    expect(def.dueDate).toBe('2026-07-25');
    expect(def.displayLabel).toBe('2026년 제1기 확정 (과세 1~6월)');
    expect(def.filingDueGuide).toBe('1~6월분 · 7월 확정 신고');
  });

  it('formatVatPeriodRangeLabel — 동년·跨연', () => {
    expect(formatVatPeriodRangeLabel('2026-01-01', '2026-06-30')).toBe(
      '1~6월',
    );
    expect(formatVatPeriodRangeLabel('2025-07-01', '2025-12-31')).toBe(
      '7~12월',
    );
  });

  it('resolveSeasonVatFiling — 시즌 월 매핑', () => {
    expect(
      resolveSeasonVatFiling(new Date('2026-04-10')).kind,
    ).toBe(VatFilingKind.PROVISIONAL_H1);
    expect(
      resolveSeasonVatFiling(new Date('2026-07-01')).kind,
    ).toBe(VatFilingKind.FINAL_H1);
    expect(
      resolveSeasonVatFiling(new Date('2026-01-15')).taxYear,
    ).toBe(2025);
    expect(resolveSeasonVatFiling(new Date('2026-01-15')).kind).toBe(
      VatFilingKind.FINAL_H2,
    );
  });

  it('예정고지 임계값 1.5억', () => {
    expect(VAT_PROVISIONAL_ASSESSMENT_SUPPLY_THRESHOLD).toBe(150_000_000n);
  });
});
