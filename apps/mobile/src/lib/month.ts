const SEOUL_TZ = 'Asia/Seoul';

function getSeoulYmd(now = new Date()): {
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

/** 달력 기준 이번 달 (서울) */
export function calendarYearMonth(now = new Date()): { year: number; month: number } {
  const { year, month } = getSeoulYmd(now);
  return { year, month };
}

/**
 * 앱 작업 월 = 달력 기준 전달 (서울).
 * 예: 달력 6월 → 작업 5월, 1월 → 전년 12월
 */
export function currentYearMonth(now = new Date()): { year: number; month: number } {
  const { year, month } = getSeoulYmd(now);
  if (month === 1) {
    return { year: year - 1, month: 12 };
  }
  return { year, month: month - 1 };
}

export function parseYearMonthParams(
  yearParam?: string,
  monthParam?: string,
): { year: number; month: number } {
  const fallback = currentYearMonth();
  const year = yearParam ? Number(yearParam) : fallback.year;
  const month = monthParam ? Number(monthParam) : fallback.month;
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    month < 1 ||
    month > 12
  ) {
    return fallback;
  }
  return { year, month };
}

export function formatMonthLabel(year: number, month: number): string {
  return `${year}년 ${month}월`;
}

/** 홈택스 연월 표기 (YYYY-MM) */
export function formatYearMonthIso(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** 귀속월 다음 달 (제출연월 등) */
export function nextCalendarMonth(
  year: number,
  month: number,
): { year: number; month: number } {
  if (month === 12) {
    return { year: year + 1, month: 1 };
  }
  return { year, month: month + 1 };
}

/** 귀속월 말일 (YYYY-MM-DD) — 지급일 기본값 */
export function lastDayOfMonthIso(year: number, month: number): string {
  const lastDay = new Date(year, month, 0).getDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

/** 홈·장부 헤더용 — 작업 중인 달을 짧게 표시 */
export function formatLedgerMonthLabel(month: number): string {
  return `${month}월 장부`;
}
