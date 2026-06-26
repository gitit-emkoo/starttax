import { VatFilingKind, VatFilingStatus } from '@prisma/client';
import {
  assertMonthReopenNotBlockedByFiledVat,
  assertVatMarkFiledReady,
  monthInVatPeriod,
} from './vat-filing-guard.util';

describe('vat-filing-guard.util', () => {
  const periodStart = new Date('2026-01-01T00:00:00.000Z');
  const periodEnd = new Date('2026-03-31T00:00:00.000Z');

  it('READY_TO_FILE만 filed 허용', () => {
    expect(() =>
      assertVatMarkFiledReady(VatFilingStatus.READY_TO_FILE),
    ).not.toThrow();
    expect(() => assertVatMarkFiledReady(VatFilingStatus.REVIEWING)).toThrow();
  });

  it('FILED 확정 기간 월 reopen → NEED_EXPERT_REVIEW', () => {
    expect(() =>
      assertMonthReopenNotBlockedByFiledVat(2026, 2, [
        {
          id: 'f1',
          kind: VatFilingKind.FINAL_H1,
          filingKey: '2026-H1-FINAL',
          periodStart: new Date('2026-01-01'),
          periodEnd: new Date('2026-06-30'),
        },
      ]),
    ).toThrow();
  });

  it('FILED 예정 기간 월 reopen → VAT_REOPEN_PROVISIONAL', () => {
    expect(() =>
      assertMonthReopenNotBlockedByFiledVat(2026, 2, [
        {
          id: 'f1',
          kind: VatFilingKind.PROVISIONAL_H1,
          filingKey: '2026-H1-PROVISIONAL',
          periodStart,
          periodEnd,
        },
      ]),
    ).toThrow();
  });

  it('monthInVatPeriod — 3월 포함, 4월 제외', () => {
    expect(monthInVatPeriod(2026, 3, periodStart, periodEnd)).toBe(true);
    expect(monthInVatPeriod(2026, 4, periodStart, periodEnd)).toBe(false);
  });
});
