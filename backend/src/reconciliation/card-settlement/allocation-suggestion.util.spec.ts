import { BillingCycleKind, SuggestionConfidence } from '@prisma/client';
import {
  assembleSuggestionResult,
  buildCalendarMonthBreakdown,
  buildCardSuggestionLines,
  computeSuggestionConfidence,
  resolveBillingPeriodForPayment,
} from './allocation-suggestion.util';

describe('allocation-suggestion.util', () => {
  it('resolves billing period ending Feb 9 for Feb 25 payment (startDay 10)', () => {
    const period = resolveBillingPeriodForPayment({
      paymentDate: new Date('2026-02-25T00:00:00.000Z'),
      billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
      billingCycleStartDay: 10,
    });

    expect(period?.billingPeriodKey).toBe('2026-01-10~2026-02-09');
    expect(period?.calendarMonths).toEqual([
      { year: 2026, month: 1 },
      { year: 2026, month: 2 },
    ]);
  });

  it('T16: splits 500k payment into Jan 300k + Feb 200k by card usage', () => {
    const usageByMonth = new Map([
      ['2026-1', 300_000],
      ['2026-2', 200_000],
    ]);

    const { lines } = buildCalendarMonthBreakdown({
      cardAmount: 500_000,
      paymentDate: new Date('2026-02-25T00:00:00.000Z'),
      billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
      billingCycleStartDay: 10,
      usageByMonth,
    });

    expect(lines).toEqual([
      { year: 2026, month: 1, amount: 300_000 },
      { year: 2026, month: 2, amount: 200_000 },
    ]);
  });

  it('C-a fallback: single calendar month when no usage data', () => {
    const { lines } = buildCalendarMonthBreakdown({
      cardAmount: 623_423,
      paymentDate: new Date('2026-05-27T00:00:00.000Z'),
      billingCycleKind: BillingCycleKind.CALENDAR_MONTH,
      billingCycleStartDay: null,
      usageByMonth: new Map(),
    });

    expect(lines).toEqual([{ year: 2026, month: 5, amount: 623_423 }]);
  });

  it('카드 미매칭 fallback → LOW confidence', () => {
    const result = assembleSuggestionResult({
      paymentEventId: 'pe-1',
      totalAmount: 500_000,
      paymentDate: new Date('2026-03-15T00:00:00.000Z'),
      cardLines: [],
      billingPeriodKey: null,
      hasUsageData: false,
    });

    expect(result.confidence).toBe(SuggestionConfidence.LOW);
    expect(result.userMessage).toContain('한 번 더 확인');
  });

  it('marks single-card single-month suggestion as HIGH confidence', () => {
    const confidence = computeSuggestionConfidence({
      cardLines: [
        {
          paymentCardId: 'c1',
          issuerName: '우리카드',
          amount: 623_423,
          calendarMonths: [{ year: 2026, month: 5, amount: 623_423 }],
        },
      ],
      totalAmount: 623_423,
      hasUsageData: false,
    });

    expect(confidence).toBe(SuggestionConfidence.HIGH);
  });
});
