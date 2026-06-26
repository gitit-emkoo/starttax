import {
  filingCalendarMonthForPaymentMonth,
  paymentMonthForFilingCalendarMonth,
} from './payment-statement-period.util';

describe('payment-statement-period.util', () => {
  it('7월 달력 → 6월 지급 귀속', () => {
    expect(paymentMonthForFilingCalendarMonth(2026, 7)).toEqual({
      year: 2026,
      month: 6,
    });
  });

  it('1월 달력 → 전년 12월 지급 귀속', () => {
    expect(paymentMonthForFilingCalendarMonth(2026, 1)).toEqual({
      year: 2025,
      month: 12,
    });
  });

  it('6월 지급 → 7월 제출 달력', () => {
    expect(filingCalendarMonthForPaymentMonth(2026, 6)).toEqual({
      year: 2026,
      month: 7,
    });
  });
});
