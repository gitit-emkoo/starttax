import { CardSettingSource } from '@prisma/client';

const SEOUL_TZ = 'Asia/Seoul';

export interface PaymentDayInference {
  paymentDayOfMonth: number;
  sampleCount: number;
}

/** 통장 카드대금 POSTED 이력에서 결제일(일) 최빈값 추정 */
export function inferPaymentDayFromDates(
  paymentDates: Date[],
): PaymentDayInference | null {
  if (paymentDates.length === 0) return null;

  const counts = new Map<number, number>();
  for (const date of paymentDates) {
    const day = getSeoulDayOfMonth(date);
    if (day < 1 || day > 31) continue;
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  if (counts.size === 0) return null;

  let bestDay = 0;
  let bestCount = 0;
  for (const [day, count] of counts) {
    if (count > bestCount) {
      bestDay = day;
      bestCount = count;
    }
  }

  return { paymentDayOfMonth: bestDay, sampleCount: paymentDates.length };
}

export function getSeoulDayOfMonth(date: Date): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: SEOUL_TZ,
    day: '2-digit',
  }).formatToParts(date);
  return Number(parts.find((p) => p.type === 'day')?.value ?? '0');
}

export function resolveEffectivePaymentDay(params: {
  storedDay: number | null;
  storedSource: CardSettingSource | null;
  presetDay: number | null;
  inferred: PaymentDayInference | null;
}): {
  paymentDayOfMonth: number | null;
  paymentDaySource: CardSettingSource | null;
  inferredFromBank: boolean;
} {
  if (
    params.storedDay != null &&
    params.storedSource === CardSettingSource.USER_CONFIRMED
  ) {
    return {
      paymentDayOfMonth: params.storedDay,
      paymentDaySource: CardSettingSource.USER_CONFIRMED,
      inferredFromBank: false,
    };
  }

  if (
    params.inferred != null &&
    params.inferred.sampleCount >= 2 &&
    (params.storedSource == null ||
      params.storedSource === CardSettingSource.INFERRED_FROM_BANK)
  ) {
    return {
      paymentDayOfMonth: params.inferred.paymentDayOfMonth,
      paymentDaySource: CardSettingSource.INFERRED_FROM_BANK,
      inferredFromBank: true,
    };
  }

  if (params.storedDay != null) {
    return {
      paymentDayOfMonth: params.storedDay,
      paymentDaySource: params.storedSource,
      inferredFromBank: params.storedSource === CardSettingSource.INFERRED_FROM_BANK,
    };
  }

  if (params.presetDay != null) {
    return {
      paymentDayOfMonth: params.presetDay,
      paymentDaySource: CardSettingSource.ISSUER_PRESET,
      inferredFromBank: false,
    };
  }

  return {
    paymentDayOfMonth: null,
    paymentDaySource: null,
    inferredFromBank: false,
  };
}
