import { VatFilingStatus } from '@prisma/client';
import { assertVatConfirmReady } from './vat-confirm-guard.util';
import { VatEligibilityStatus } from './vat-eligibility.types';

describe('vat-confirm-guard.util', () => {
  const base = {
    status: VatFilingStatus.REVIEWING,
    preparedAt: new Date('2026-06-01'),
    omissionCheckCompletedAt: new Date('2026-06-01'),
    eligibility: {
      status: VatEligibilityStatus.SELF_SERVE_AVAILABLE,
      reasons: [],
    },
    pendingBlockingCount: 0,
    crossCheck: {
      transactionOutputVat: 100,
      journalOutputVat: 100,
      transactionInputVat: 50,
      journalInputVat: 50,
      outputDelta: 0,
      inputDelta: 0,
      isWithinTolerance: true,
    },
    needsReprepare: false,
  };

  it('REVIEWING + 게이트 통과 → OK', () => {
    expect(() => assertVatConfirmReady(base)).not.toThrow();
  });

  it('READY_TO_FILE → idempotent OK', () => {
    expect(() =>
      assertVatConfirmReady({
        ...base,
        status: VatFilingStatus.READY_TO_FILE,
      }),
    ).not.toThrow();
  });

  it('BLOCKING 중복 → 거부', () => {
    expect(() =>
      assertVatConfirmReady({ ...base, pendingBlockingCount: 2 }),
    ).toThrow();
  });

  it('needsReprepare → 거부', () => {
    expect(() =>
      assertVatConfirmReady({ ...base, needsReprepare: true }),
    ).toThrow();
  });

  it('누락 확인 미완료 → 거부', () => {
    expect(() =>
      assertVatConfirmReady({ ...base, omissionCheckCompletedAt: null }),
    ).toThrow();
  });

  it('VAT_JOURNAL_MISMATCH — 전표 불일치 → 거부', () => {
    expect(() =>
      assertVatConfirmReady({
        ...base,
        crossCheck: {
          transactionOutputVat: 100,
          journalOutputVat: 90,
          transactionInputVat: 50,
          journalInputVat: 50,
          outputDelta: 10,
          inputDelta: 0,
          isWithinTolerance: false,
        },
      }),
    ).toThrow();
  });
});
