/**
 * 결산·거래검토 카드용 계정 표시 (대분류-소분류).
 * displayLabel(직원 식대 등)과 별도 — 유저에게는 장부 계정 구조를 보여준다.
 */
export function shortenAccountTitleForDisplay(accountTitle: string): string {
  if (accountTitle.endsWith('비') && accountTitle.length > 1) {
    return accountTitle.slice(0, -1);
  }
  return accountTitle;
}

export function formatAccountSettlementLine(
  accountTitle: string | null | undefined,
  subAccountTitle: string | null | undefined,
): string | null {
  if (!accountTitle?.trim()) {
    return null;
  }
  const main = shortenAccountTitleForDisplay(accountTitle.trim());
  if (subAccountTitle?.trim()) {
    return `${main}-${subAccountTitle.trim()}`;
  }
  return main;
}
