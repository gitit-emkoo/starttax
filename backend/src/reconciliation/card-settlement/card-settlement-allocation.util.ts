const SEOUL_TZ = 'Asia/Seoul';

export interface SettlementAllocationLine {
  year: number;
  month: number;
  amount: number;
}

/** 통장 출금일(서울 기준) — C-a 내부 대사용 기본 귀속월 */
export function getCalendarMonthFromPaymentDate(date: Date): {
  year: number;
  month: number;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SEOUL_TZ,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(date);

  const pick = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');

  return { year: pick('year'), month: pick('month') };
}

/** C-a: 출금액 전액을 출금월 1줄로 기록 (사용자 입력 없음) */
export function buildDefaultSettlementAllocations(
  paymentDate: Date,
  amount: number,
): SettlementAllocationLine[] {
  const { year, month } = getCalendarMonthFromPaymentDate(paymentDate);
  return [{ year, month, amount }];
}
