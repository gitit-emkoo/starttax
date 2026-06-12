import { JournalLineSide } from '@prisma/client';
import type { JournalEntryPlan } from '../../accounting/journal/journal-entry.builder';

const AR_RECEIVABLE_ACCOUNT = '매출채권';

/** AR 발생 전표 — 매출채권 차변에 Vendor 상호 보조계정 부여 */
export function applyVendorReceivableSubToPlan(
  plan: JournalEntryPlan,
  subAccountTitle: string,
): JournalEntryPlan {
  return {
    ...plan,
    lines: plan.lines.map((line) =>
      line.accountTitle === AR_RECEIVABLE_ACCOUNT &&
      line.side === JournalLineSide.DEBIT
        ? { ...line, subAccountTitle }
        : line,
    ),
  };
}
