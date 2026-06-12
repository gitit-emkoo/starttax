/** docs/12 — 22시(밤 10시) 이후 배달 */
export const LATE_NIGHT_HOUR_START = 22;

export function isLateNight(hour: number | undefined): boolean {
  if (hour === undefined) return false;
  return hour >= LATE_NIGHT_HOUR_START || hour < 5;
}

export function extractHourFromRawPayload(raw: unknown): number | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const o = raw as Record<string, unknown>;
  for (const key of ['time', 'transactionTime', '승인시간', '거래시간', 'hour']) {
    const v = o[key];
    if (typeof v === 'string') {
      const m = v.match(/(\d{1,2}):\d{2}/);
      if (m) return parseInt(m[1], 10);
    }
    if (typeof v === 'number' && v >= 0 && v <= 23) return v;
  }
  return undefined;
}
