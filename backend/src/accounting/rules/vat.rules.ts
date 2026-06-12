import { VatStatus } from '@prisma/client';

const ACCOUNT_VAT_ALLOWED: Record<string, readonly VatStatus[]> = {
  접대비: [VatStatus.NON_DEDUCTIBLE],
  도서인쇄비: [VatStatus.EXEMPT, VatStatus.DEDUCTIBLE],
  광고선전비: [
    VatStatus.DEDUCTIBLE,
    VatStatus.ZERO_RATED,
    VatStatus.OUT_OF_SCOPE,
  ],
};

/** docs/14 §10 — 여객운송 등 불공제 보조계정 */
const TRAVEL_SUB_NON_DEDUCTIBLE = new Set([
  '택시',
  'KTX/SRT',
  '고속버스',
  '항공/고속버스',
]);

/** docs/14 §10 — 업무용 주차 등 공제 가능 보조계정 */
const TRAVEL_SUB_DEDUCTIBLE_DEFAULT = new Set(['주차비']);

export function isAccountVatAllowed(
  accountTitle: string,
  vatStatus: VatStatus,
  subAccountTitle?: string | null,
): boolean {
  if (accountTitle === '여비교통비') {
    return (
      vatStatus === VatStatus.DEDUCTIBLE ||
      vatStatus === VatStatus.NON_DEDUCTIBLE
    );
  }

  const allowed = ACCOUNT_VAT_ALLOWED[accountTitle];
  if (!allowed) {
    return true;
  }
  return allowed.includes(vatStatus);
}

/**
 * 대·보조계정 기준 VAT 확정 (docs/05 §6-3, §6-4, docs/14 §10)
 */
export function resolveVatForAccountLine(
  accountTitle: string,
  subAccountTitle: string | null | undefined,
  suggestedVat: VatStatus,
): VatStatus {
  if (accountTitle === '접대비') {
    return VatStatus.NON_DEDUCTIBLE;
  }

  if (accountTitle === '여비교통비' && subAccountTitle) {
    if (TRAVEL_SUB_DEDUCTIBLE_DEFAULT.has(subAccountTitle)) {
      return VatStatus.DEDUCTIBLE;
    }
    if (TRAVEL_SUB_NON_DEDUCTIBLE.has(subAccountTitle)) {
      return VatStatus.NON_DEDUCTIBLE;
    }
    // 출장교통·하이패스·주유 등 — 룰 제안값 유지 (승용차 기본 불공제, 차량 확인 후 공제 가능)
    return suggestedVat;
  }

  return suggestedVat;
}

/** @deprecated resolveVatForAccountLine 사용 */
export function resolveVatForAccount(
  accountTitle: string,
  suggestedVat: VatStatus,
  subAccountTitle?: string | null,
): VatStatus {
  return resolveVatForAccountLine(
    accountTitle,
    subAccountTitle,
    suggestedVat,
  );
}
