import type { FilingObligationDef } from '@/constants/filingObligations';
import { FILING_OBLIGATIONS } from '@/constants/filingObligations';
import { calendarYearMonth } from '@/lib/month';

/**
 * 신고 섹션 노출 SSoT — docs/02 §3, docs/09 §4
 *
 * - 할 일·장부: 귀속월(전월) — `currentYearMonth`
 * - 신고 카드 시즌: 달력 월 — 본 모듈
 */
export function isSeasonalFilingVisible(
  def: FilingObligationDef,
  calendarMonth: number,
): boolean {
  if (def.visibility === 'trigger') {
    return false;
  }
  if (def.visibility === 'always') {
    return true;
  }
  if (!def.visibleMonths?.length) {
    return true;
  }
  return def.visibleMonths.includes(calendarMonth);
}

export function resolveSeasonalFilingObligations(
  now = new Date(),
): FilingObligationDef[] {
  const { month: calendarMonth } = calendarYearMonth(now);
  return FILING_OBLIGATIONS.filter((def) =>
    isSeasonalFilingVisible(def, calendarMonth),
  );
}

/** 간이지급명세(사업소득): 지급 귀속월 → 제출 달력 월(다음 달) */
export function filingCalendarMonthForPaymentMonth(
  paymentYear: number,
  paymentMonth: number,
): { year: number; month: number } {
  if (paymentMonth === 12) {
    return { year: paymentYear + 1, month: 1 };
  }
  return { year: paymentYear, month: paymentMonth + 1 };
}

export function paymentMonthForFilingCalendarMonth(
  calendarYear: number,
  calendarMonth: number,
): { year: number; month: number } {
  if (calendarMonth === 1) {
    return { year: calendarYear - 1, month: 12 };
  }
  return { year: calendarYear, month: calendarMonth - 1 };
}

/** 근로 지급명세: 달력 3월에 전년도 귀속 신고 (docs/03 §5) */
export function employedIncomeTaxYearForFilingSeason(now = new Date()): number {
  const { year } = calendarYearMonth(now);
  return year - 1;
}
