/** 카드사명 → 서버 issuerKey (결제수단 저장 시) */
export function deriveIssuerKeyFromIssuerName(issuerName: string): string {
  const normalized = issuerName.trim().toLowerCase().replace(/\s+/g, '');
  if (!normalized) return '';
  const stripped = normalized.replace(
    /(?:신용|체크|credit|check|card|카드)+$/g,
    '',
  );
  return stripped.length >= 2 ? stripped : normalized;
}
