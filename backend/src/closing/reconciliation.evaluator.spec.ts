import { MonthReconciliationStatus } from '@prisma/client';
import { evaluateMonthReconciliation } from './reconciliation.evaluator';

describe('evaluateMonthReconciliation', () => {
  it('returns OK when no attention items', () => {
    const result = evaluateMonthReconciliation({
      unpostedCandidateCount: 0,
      allocationIncompleteCount: 0,
      allocationMismatchCount: 0,
      misclassifiedBankExpenseCount: 0,
      strictMode: false,
    });

    expect(result.status).toBe(MonthReconciliationStatus.OK);
    expect(result.message).toBeNull();
  });

  it('returns ATTENTION for unposted candidates in default mode', () => {
    const result = evaluateMonthReconciliation({
      unpostedCandidateCount: 2,
      allocationIncompleteCount: 0,
      allocationMismatchCount: 0,
      misclassifiedBankExpenseCount: 0,
      strictMode: false,
    });

    expect(result.status).toBe(MonthReconciliationStatus.ATTENTION);
    expect(result.message).toContain('카드값 납부 확인 2건');
  });

  it('T17 — returns BLOCKED for allocation mismatch in strict mode', () => {
    const result = evaluateMonthReconciliation({
      unpostedCandidateCount: 0,
      allocationIncompleteCount: 0,
      allocationMismatchCount: 1,
      misclassifiedBankExpenseCount: 0,
      strictMode: true,
    });

    expect(result.status).toBe(MonthReconciliationStatus.BLOCKED);
    expect(result.message).toContain('전문가 확인이 필요해요');
    expect(result.message).toContain('카드값 정리 금액 불일치 1건');
  });

  it('T17 — allocation mismatch stays ATTENTION in default mode', () => {
    const result = evaluateMonthReconciliation({
      unpostedCandidateCount: 0,
      allocationIncompleteCount: 0,
      allocationMismatchCount: 1,
      misclassifiedBankExpenseCount: 0,
      strictMode: false,
    });

    expect(result.status).toBe(MonthReconciliationStatus.ATTENTION);
    expect(result.message).toContain('카드값 정리 금액 불일치 1건');
  });

  it('returns BLOCKED for misclassified expenses in strict mode', () => {
    const result = evaluateMonthReconciliation({
      unpostedCandidateCount: 0,
      allocationIncompleteCount: 0,
      allocationMismatchCount: 0,
      misclassifiedBankExpenseCount: 1,
      strictMode: true,
    });

    expect(result.status).toBe(MonthReconciliationStatus.BLOCKED);
    expect(result.message).toContain('통장 카드값이 비용으로 처리된 건 1건');
  });
});
