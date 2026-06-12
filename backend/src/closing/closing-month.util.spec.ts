import {
  buildMonthCloseCalendarMessage,
  isMonthPeriodEnded,
  lastDayOfMonth,
} from './closing-month.util';

describe('closing-month calendar', () => {
  it('lastDayOfMonth returns 31 for May', () => {
    expect(lastDayOfMonth(2026, 5)).toBe(31);
  });

  it('isMonthPeriodEnded is false during target month', () => {
    expect(
      isMonthPeriodEnded(2026, 5, new Date('2026-05-26T12:00:00+09:00')),
    ).toBe(false);
  });

  it('isMonthPeriodEnded is true from next month', () => {
    expect(
      isMonthPeriodEnded(2026, 5, new Date('2026-06-01T00:00:00+09:00')),
    ).toBe(true);
  });

  it('buildMonthCloseCalendarMessage', () => {
    expect(buildMonthCloseCalendarMessage(2026, 5)).toContain('31일');
    expect(buildMonthCloseCalendarMessage(2026, 5)).toContain('6월 1일');
  });
});
