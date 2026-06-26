import { VatFilingKind } from '@prisma/client';

/** docs/30 §2-4 — 예정고지세액 50만 원 미만 징수 제외 (국세청·고지서 SSoT) */
export const VAT_PROVISIONAL_ASSESSMENT_MIN_COLLECTION = 500_000;

export type VatProvisionalAssessmentMode = 'PAY' | 'WAIVED' | 'UNKNOWN';

export type VatProvisionalAssessmentGuide = {
  mode: VatProvisionalAssessmentMode;
  /** 직전 확정 납부(환급)세액 — FILED 건 없으면 null */
  priorFinalPayableTax: number | null;
  /** 예정고지 추정액(힌트) — 고지서·국세청이 SSoT */
  suggestedNoticeTax: number | null;
};

/** 예정고지 산정 기준 직전 **확정** 신고 종류 (docs/30 §6-5) */
export function priorFinalKindForProvisionalAssessment(
  kind: VatFilingKind,
): { priorKind: VatFilingKind; priorTaxYear: number } | null {
  switch (kind) {
    case VatFilingKind.PROVISIONAL_H1:
      return {
        priorKind: VatFilingKind.FINAL_H2,
        priorTaxYear: 0, // caller supplies taxYear - 1
      };
    case VatFilingKind.PROVISIONAL_H2:
      return {
        priorKind: VatFilingKind.FINAL_H1,
        priorTaxYear: 0, // caller supplies same taxYear
      };
    default:
      return null;
  }
}

export function resolvePriorFinalFilingKey(
  kind: VatFilingKind,
  taxYear: number,
): { priorKind: VatFilingKind; priorTaxYear: number } | null {
  const base = priorFinalKindForProvisionalAssessment(kind);
  if (!base) {
    return null;
  }

  return {
    priorKind: base.priorKind,
    priorTaxYear:
      kind === VatFilingKind.PROVISIONAL_H1 ? taxYear - 1 : taxYear,
  };
}

/**
 * 직전 확정 (30) 납부세액 기준 예정고지 모드 힌트.
 * 환급·0원·50%가 50만 미만 → WAIVED (KWCC 2024.10).
 * 양수 납부 × 50% ≥ 50만 → PAY (KWCC 2024.4 = 871,000).
 */
export function buildProvisionalAssessmentGuide(
  priorFinalPayableTax: number | null | undefined,
): VatProvisionalAssessmentGuide {
  if (priorFinalPayableTax == null || !Number.isFinite(priorFinalPayableTax)) {
    return {
      mode: 'UNKNOWN',
      priorFinalPayableTax: null,
      suggestedNoticeTax: null,
    };
  }

  const priorPaid = Math.max(0, Math.round(priorFinalPayableTax));
  const suggestedNoticeTax = Math.round(priorPaid * 0.5);

  if (priorPaid === 0 || suggestedNoticeTax < VAT_PROVISIONAL_ASSESSMENT_MIN_COLLECTION) {
    return {
      mode: 'WAIVED',
      priorFinalPayableTax: Math.round(priorFinalPayableTax),
      suggestedNoticeTax: suggestedNoticeTax > 0 ? suggestedNoticeTax : 0,
    };
  }

  return {
    mode: 'PAY',
    priorFinalPayableTax: Math.round(priorFinalPayableTax),
    suggestedNoticeTax,
  };
}

export function provisionalAssessmentReasons(
  mode: VatProvisionalAssessmentMode,
  filingDueGuide: string,
): string[] {
  switch (mode) {
    case 'PAY':
      return [
        '직전 과세기간 공급가액이 1.5억 원 미만으로 예정고지 대상입니다.',
        `${filingDueGuide} — 국세청·우편 고지서 금액을 확인해 납부해 주세요.`,
        '이번 시즌에는 별지 집계 없이 납부만 하시면 됩니다. 확정 신고 때 (24)란에 반영합니다.',
      ];
    case 'WAIVED':
      return [
        '직전 과세기간 공급가액이 1.5억 원 미만으로 예정고지 대상이나, 고지 세액이 50만 원 미만이면 징수하지 않을 수 있습니다.',
        `${filingDueGuide} — 이번에는 납부 없이 다음 확정 신고를 준비해 주세요.`,
        '7~9월(또는 1~3월) 거래는 홈 「월 마감」에서 통장·카드 자료를 정리해 주세요.',
      ];
    default:
      return [
        '직전 과세기간 공급가액이 1.5억 원 미만으로 예정고지 대상입니다.',
        '국세청·세무사 고지서로 납부 여부·금액을 확인해 주세요.',
        '이번 시즌에는 별지 집계 없이 안내만 제공합니다.',
      ];
  }
}
