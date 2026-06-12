export interface MonthRange {
  year: number;
  month: number;
  monthKey: string;
  start: Date;
  endExclusive: Date;
}

/** 앱 작업 월 = 달력 기준 전달 (서울) */
export function getActiveLedgerYearMonth(now = new Date()): {
  year: number;
  month: number;
} {
  const today = getSeoulYmd(now);
  if (today.month === 1) {
    return { year: today.year - 1, month: 12 };
  }
  return { year: today.year, month: today.month - 1 };
}

export function buildMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

const SEOUL_TZ = 'Asia/Seoul';

/** 앱 기준(서울) 오늘 날짜 */
export function getSeoulYmd(now = new Date()): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SEOUL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const pick = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');

  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
  };
}

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * 대상 월의 말일이 지난 뒤인지 (서울 기준 다음 달 1일 0시 이후).
 * 예: 5월 마감 → 6월 1일(서울)부터 true
 */
export function isMonthPeriodEnded(
  year: number,
  month: number,
  now = new Date(),
): boolean {
  const today = getSeoulYmd(now);
  if (today.year > year) return true;
  if (today.year < year) return false;
  return today.month > month;
}

export function buildMonthCloseCalendarMessage(year: number, month: number): string {
  const lastDay = lastDayOfMonth(year, month);
  const nextMonth = month === 12 ? 1 : month + 1;
  return `${month}월은 ${lastDay}일까지 거래가 있을 수 있습니다. ${month}월 말일이 지난 후(${nextMonth}월 1일부터) 마감할 수 있습니다.`;
}

export function parseMonthRange(year: number, month: number): MonthRange {
  if (month < 1 || month > 12) {
    throw new Error(`Invalid month: ${month}`);
  }
  const start = new Date(Date.UTC(year, month - 1, 1));
  const endExclusive = new Date(Date.UTC(year, month, 1));
  return {
    year,
    month,
    monthKey: buildMonthKey(year, month),
    start,
    endExclusive,
  };
}
