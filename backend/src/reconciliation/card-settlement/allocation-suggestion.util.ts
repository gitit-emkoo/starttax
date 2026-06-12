import { BillingCycleKind, SuggestionConfidence } from '@prisma/client';
import type {
  AllocationSuggestionResult,
  CalendarMonthKey,
  SuggestionCalendarMonthLine,
  SuggestionCardLine,
} from './allocation-suggestion.types';
import { getCalendarMonthFromPaymentDate } from './card-settlement-allocation.util';

const SEOUL_TZ = 'Asia/Seoul';

export interface BillingPeriodRange {
  billingPeriodKey: string;
  start: CalendarMonthKey;
  end: CalendarMonthKey;
  /** Inclusive calendar months overlapping the billing period */
  calendarMonths: CalendarMonthKey[];
}

export interface CardSuggestionInput {
  paymentCardId: string;
  issuerName: string;
  amount: number;
  billingCycleKind: BillingCycleKind;
  billingCycleStartDay: number | null;
  usageByMonth: Map<string, number>;
  paymentDate: Date;
}

export function formatMonthLabel(year: number, month: number): string {
  return `${month}월`;
}

export function formatAmountWon(amount: number): string {
  return amount.toLocaleString('ko-KR');
}

export function monthKey(year: number, month: number): string {
  return `${year}-${month}`;
}

export function getSeoulYmd(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SEOUL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const pick = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');

  return { year: pick('year'), month: pick('month'), day: pick('day') };
}

function addMonths(year: number, month: number, delta: number): CalendarMonthKey {
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function formatPeriodDate(key: CalendarMonthKey, day: number): string {
  const dd = String(day).padStart(2, '0');
  const mm = String(key.month).padStart(2, '0');
  return `${key.year}-${mm}-${dd}`;
}

/** MONTH_START_TO_NEXT: 결제일 기준 가장 최근 마감 청구기간 */
export function resolveBillingPeriodForPayment(params: {
  paymentDate: Date;
  billingCycleKind: BillingCycleKind;
  billingCycleStartDay: number | null;
}): BillingPeriodRange | null {
  const { paymentDate, billingCycleKind, billingCycleStartDay } = params;

  if (billingCycleKind === BillingCycleKind.CALENDAR_MONTH) {
    const { year, month } = getCalendarMonthFromPaymentDate(paymentDate);
    return {
      billingPeriodKey: `${year}-${String(month).padStart(2, '0')}`,
      start: { year, month },
      end: { year, month },
      calendarMonths: [{ year, month }],
    };
  }

  const startDay = billingCycleStartDay ?? 1;
  if (startDay < 1 || startDay > 28) {
    return null;
  }

  // 1일 시작 = 전월 캘린더 1일~말일 청구 (신한·KB 등)
  if (startDay === 1) {
    const { year, month } = getSeoulYmd(paymentDate);
    const prev = addMonths(year, month, -1);
    const lastDay = daysInMonth(prev.year, prev.month);
    const billingPeriodKey = `${formatPeriodDate(prev, 1)}~${formatPeriodDate(prev, lastDay)}`;
    return {
      billingPeriodKey,
      start: prev,
      end: prev,
      calendarMonths: [prev],
    };
  }

  const { year, month, day } = getSeoulYmd(paymentDate);
  const endDay = startDay - 1;

  let periodEnd: CalendarMonthKey & { day: number };
  if (day >= startDay) {
    periodEnd = { year, month, day: endDay };
  } else {
    const prev = addMonths(year, month, -1);
    periodEnd = { year: prev.year, month: prev.month, day: endDay };
  }

  const periodStartMonth = addMonths(periodEnd.year, periodEnd.month, -1);
  const periodStart: CalendarMonthKey = {
    year: periodStartMonth.year,
    month: periodStartMonth.month,
  };
  const periodEndKey: CalendarMonthKey = {
    year: periodEnd.year,
    month: periodEnd.month,
  };

  const billingPeriodKey = `${formatPeriodDate(periodStart, startDay)}~${formatPeriodDate(
    periodEndKey,
    endDay,
  )}`;

  const calendarMonths: CalendarMonthKey[] = [];
  let cursor = { ...periodStart };
  const endMarker = periodEndKey;
  while (
    cursor.year < endMarker.year ||
    (cursor.year === endMarker.year && cursor.month <= endMarker.month)
  ) {
    calendarMonths.push({ year: cursor.year, month: cursor.month });
    cursor = addMonths(cursor.year, cursor.month, 1);
  }

  return {
    billingPeriodKey,
    start: periodStart,
    end: periodEndKey,
    calendarMonths,
  };
}

/** 사용액 비율로 월별 breakdown — 데이터 없으면 C-a fallback(출금월 1줄) */
export function buildCalendarMonthBreakdown(params: {
  cardAmount: number;
  paymentDate: Date;
  billingCycleKind: BillingCycleKind;
  billingCycleStartDay: number | null;
  usageByMonth: Map<string, number>;
}): { lines: SuggestionCalendarMonthLine[]; billingPeriodKey: string | null } {
  const fallbackMonth = getCalendarMonthFromPaymentDate(params.paymentDate);
  const fallbackLine = {
    year: fallbackMonth.year,
    month: fallbackMonth.month,
    amount: params.cardAmount,
  };

  const period =
    params.billingCycleKind === BillingCycleKind.MONTH_START_TO_NEXT
      ? resolveBillingPeriodForPayment({
          paymentDate: params.paymentDate,
          billingCycleKind: params.billingCycleKind,
          billingCycleStartDay: params.billingCycleStartDay,
        })
      : null;

  const candidateMonths =
    period?.calendarMonths ??
    (params.billingCycleKind === BillingCycleKind.CALENDAR_MONTH
      ? [fallbackMonth]
      : [fallbackMonth]);

  const weights: { key: CalendarMonthKey; usage: number }[] = [];
  for (const m of candidateMonths) {
    const usage = params.usageByMonth.get(monthKey(m.year, m.month)) ?? 0;
    if (usage > 0) {
      weights.push({ key: m, usage });
    }
  }

  if (weights.length === 0) {
    return { lines: [fallbackLine], billingPeriodKey: period?.billingPeriodKey ?? null };
  }

  if (weights.length === 1) {
    return {
      lines: [{ ...weights[0]!.key, amount: params.cardAmount }],
      billingPeriodKey: period?.billingPeriodKey ?? null,
    };
  }

  const totalUsage = weights.reduce((s, w) => s + w.usage, 0);
  if (totalUsage <= 0) {
    return { lines: [fallbackLine], billingPeriodKey: period?.billingPeriodKey ?? null };
  }

  const lines: SuggestionCalendarMonthLine[] = [];
  let allocated = 0;
  for (let i = 0; i < weights.length; i += 1) {
    const w = weights[i]!;
    const isLast = i === weights.length - 1;
    const amount = isLast
      ? params.cardAmount - allocated
      : Math.round((params.cardAmount * w.usage) / totalUsage);
    allocated += amount;
    lines.push({ year: w.key.year, month: w.key.month, amount });
  }

  return { lines, billingPeriodKey: period?.billingPeriodKey ?? null };
}

export function buildCardSuggestionLines(
  inputs: CardSuggestionInput[],
): { cardLines: SuggestionCardLine[]; billingPeriodKey: string | null } {
  const cardLines: SuggestionCardLine[] = [];
  let billingPeriodKey: string | null = null;

  for (const input of inputs) {
    const { lines, billingPeriodKey: periodKey } = buildCalendarMonthBreakdown({
      cardAmount: input.amount,
      paymentDate: input.paymentDate,
      billingCycleKind: input.billingCycleKind,
      billingCycleStartDay: input.billingCycleStartDay,
      usageByMonth: input.usageByMonth,
    });

    if (!billingPeriodKey && periodKey) {
      billingPeriodKey = periodKey;
    }

    cardLines.push({
      paymentCardId: input.paymentCardId,
      issuerName: input.issuerName,
      amount: input.amount,
      calendarMonths: lines,
    });
  }

  return { cardLines, billingPeriodKey };
}

export function buildSuggestionUserMessage(
  cardLines: SuggestionCardLine[],
  paymentDate: Date,
): string {
  if (cardLines.length === 0) {
    const { year, month } = getCalendarMonthFromPaymentDate(paymentDate);
    return `이번 통장 출금은 ${year}년 ${month}월 카드 사용분으로 보여요. 맞나요?`;
  }

  const card = cardLines[0]!;
  if (card.calendarMonths.length > 1) {
    const parts = card.calendarMonths.map(
      (m) => `${formatMonthLabel(m.year, m.month)} ${formatAmountWon(m.amount)}원`,
    );
    return `이번 출금은 ${parts.join(' + ')} 사용분으로 보여요. 맞나요?`;
  }

  const month = card.calendarMonths[0];
  if (month) {
    return `이번 통장 출금은 ${month.year}년 ${formatMonthLabel(month.year, month.month)} ${formatAmountWon(month.amount)}원 사용분으로 보여요. 맞나요?`;
  }

  return `이번 통장 출금은 ${card.issuerName} 카드값 ${formatAmountWon(card.amount)}원으로 보여요. 맞나요?`;
}

export function computeSuggestionConfidence(params: {
  cardLines: SuggestionCardLine[];
  totalAmount: number;
  hasUsageData: boolean;
}): SuggestionConfidence {
  const { cardLines, totalAmount, hasUsageData } = params;

  if (cardLines.length === 0) {
    return SuggestionConfidence.LOW;
  }

  const sum = cardLines.reduce((s, c) => s + c.amount, 0);
  if (sum !== totalAmount) {
    return SuggestionConfidence.LOW;
  }

  const singleCardSingleMonth =
    cardLines.length === 1 && cardLines[0]!.calendarMonths.length === 1;

  if (singleCardSingleMonth) {
    return SuggestionConfidence.HIGH;
  }

  if (hasUsageData) {
    return SuggestionConfidence.HIGH;
  }

  return SuggestionConfidence.LOW;
}

export function assembleSuggestionResult(params: {
  paymentEventId: string;
  totalAmount: number;
  paymentDate: Date;
  cardLines: SuggestionCardLine[];
  billingPeriodKey: string | null;
  hasUsageData: boolean;
}): AllocationSuggestionResult {
  const confidence = computeSuggestionConfidence({
    cardLines: params.cardLines,
    totalAmount: params.totalAmount,
    hasUsageData: params.hasUsageData,
  });

  let userMessage = buildSuggestionUserMessage(params.cardLines, params.paymentDate);
  if (confidence === SuggestionConfidence.LOW) {
    userMessage =
      '카드 사용 내역만으로는 이번 출금을 확실히 나누기 어려워요. 한 번 더 확인해 주세요.';
  }

  return {
    paymentEventId: params.paymentEventId,
    totalAmount: params.totalAmount,
    confidence,
    userMessage,
    cardLines: params.cardLines,
    billingPeriodKey: params.billingPeriodKey,
  };
}
