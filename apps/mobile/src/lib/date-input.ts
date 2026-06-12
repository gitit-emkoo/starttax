/** YYYY-MM-DD — 달력상 유효한 날짜만 허용 */
export function isValidIsoDateString(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return false;
  }
  const parsed = new Date(`${trimmed}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) {
    return false;
  }
  return parsed.toISOString().slice(0, 10) === trimmed;
}

export function formatIsoDateLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${y}년 ${Number(m)}월 ${Number(d)}일`;
}
