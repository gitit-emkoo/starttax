import { BillingCycleKind, CardSettingSource } from '@prisma/client';

export interface CardBillingPreset {
  billingCycleKind: BillingCycleKind;
  billingCycleStartDay: number | null;
  paymentDayOfMonth: number | null;
}

/** 카드사 issuerKey → 청구·결제 프리셋 (온보딩 제안용, 사용자 직접 입력 UX 아님) */
const ISSUER_BILLING_PRESETS: Record<string, CardBillingPreset> = {
  삼성: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 10,
    paymentDayOfMonth: 25,
  },
  samsung: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 10,
    paymentDayOfMonth: 25,
  },
  신한: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 15,
  },
  shinhan: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 15,
  },
  kb: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 10,
  },
  국민: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 10,
  },
  현대: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 23,
  },
  hyundai: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 23,
  },
  롯데: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 15,
  },
  lotte: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 15,
  },
  우리: {
    billingCycleKind: BillingCycleKind.CALENDAR_MONTH,
    billingCycleStartDay: null,
    paymentDayOfMonth: 25,
  },
  woori: {
    billingCycleKind: BillingCycleKind.CALENDAR_MONTH,
    billingCycleStartDay: null,
    paymentDayOfMonth: 25,
  },
  nh: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 15,
  },
  농협: {
    billingCycleKind: BillingCycleKind.MONTH_START_TO_NEXT,
    billingCycleStartDay: 1,
    paymentDayOfMonth: 15,
  },
};

export function resolveIssuerBillingPreset(
  issuerKey: string,
): CardBillingPreset | null {
  const key = issuerKey.trim().toLowerCase();
  if (!key) return null;
  return ISSUER_BILLING_PRESETS[key] ?? null;
}

export function buildPayableSubAccountTitle(issuerName: string): string {
  const trimmed = issuerName.trim();
  if (!trimmed) return '법인카드';
  if (trimmed.endsWith('카드')) return trimmed;
  return `${trimmed}카드`;
}

export interface BillingProfileProposal {
  paymentDayOfMonth: number | null;
  billingCycleKind: BillingCycleKind;
  billingCycleStartDay: number | null;
  paymentDaySource: CardSettingSource | null;
  billingCycleSource: CardSettingSource | null;
  userMessage: string | null;
  inferredFromBank: boolean;
}

export function formatPaymentDayUserMessage(
  issuerName: string,
  paymentDayOfMonth: number | null,
  inferredFromBank: boolean,
): string | null {
  if (paymentDayOfMonth == null) {
    return `${issuerName.trim() || '이 카드'}의 카드값 결제일을 확인해 주세요.`;
  }
  if (inferredFromBank) {
    return `최근 통장 출금 기록을 보면 ${issuerName.trim() || '이 카드'}는 매월 ${paymentDayOfMonth}일쯤 빠져나가는 것으로 보여요. 맞나요?`;
  }
  return `${issuerName.trim() || '이 카드'}는 보통 매월 ${paymentDayOfMonth}일쯤 결제돼요. 맞나요?`;
}
