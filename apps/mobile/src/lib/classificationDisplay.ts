import type { ReviewBadgeKind, VatStatus } from '@/api/types';
import { VAT_STATUS_LABEL } from '@/constants/vatStatus';

/** 분류·회계 확정 전에는 계정 줄을 숨김 (추천 계정 placeholder 혼선 방지) */
export function shouldShowAccountClassification(
  reviewBadge: ReviewBadgeKind,
): boolean {
  return reviewBadge !== 'NEEDS_CONFIRMATION';
}

/** API accountLine 미포함 시 로컬 폴백 */
export function fallbackAccountLine(
  accountTitle: string | null | undefined,
  subAccountTitle: string | null | undefined,
): string | null {
  if (!accountTitle?.trim()) return null;
  const main =
    accountTitle.endsWith('비') && accountTitle.length > 1
      ? accountTitle.slice(0, -1)
      : accountTitle;
  if (subAccountTitle?.trim()) {
    return `${main}-${subAccountTitle.trim()}`;
  }
  return main;
}

export function formatClassificationSummary(
  accountLine: string | null | undefined,
  vatStatus: VatStatus | null | undefined,
): string {
  if (!accountLine?.trim()) {
    return '-';
  }
  const vatLabel = vatStatus ? VAT_STATUS_LABEL[vatStatus] : '-';
  return `${accountLine} / ${vatLabel}`;
}
