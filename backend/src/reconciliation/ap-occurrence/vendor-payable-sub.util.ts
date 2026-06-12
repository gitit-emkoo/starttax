import { JournalLineSide } from '@prisma/client';
import type { JournalEntryPlan } from '../../accounting/journal/journal-entry.builder';

/** AP 발생 전표 — 미지급금 대변에 Vendor 상호 보조계정 부여 */
export function applyVendorPayableSubToPlan(
  plan: JournalEntryPlan,
  subAccountTitle: string,
): JournalEntryPlan {
  return {
    ...plan,
    lines: plan.lines.map((line) =>
      line.accountTitle === '미지급금' && line.side === JournalLineSide.CREDIT
        ? { ...line, subAccountTitle }
        : line,
    ),
  };
}
