/** docs/03 §5 — 지급 다음 달 제출 (간이지급명세서) */

export function paymentMonthForFilingCalendarMonth(
  calendarYear: number,
  calendarMonth: number,
): { year: number; month: number } {
  if (calendarMonth === 1) {
    return { year: calendarYear - 1, month: 12 };
  }
  return { year: calendarYear, month: calendarMonth - 1 };
}

export function filingCalendarMonthForPaymentMonth(
  paymentYear: number,
  paymentMonth: number,
): { year: number; month: number } {
  if (paymentMonth === 12) {
    return { year: paymentYear + 1, month: 1 };
  }
  return { year: paymentYear, month: paymentMonth + 1 };
}

export function formatPaymentMonthLabel(year: number, month: number): string {
  return `${year}년 ${month}월`;
}

export function formatFilingMonthLabel(year: number, month: number): string {
  return `${year}년 ${month}월`;
}
