const ISSUER_NAME_SUFFIX_RE = /(?:신용|체크|credit|check|card|카드)+$/g;

/** 카드사명 → 통장 적요 매칭용 issuerKey (내부 저장) */
export function deriveIssuerKeyFromIssuerName(issuerName: string): string {
  const normalized = issuerName.trim().toLowerCase().replace(/\s+/g, '');
  if (!normalized) {
    return '';
  }
  const stripped = normalized.replace(ISSUER_NAME_SUFFIX_RE, '').trim();
  return stripped.length >= 2 ? stripped : normalized;
}

export function resolvePaymentCardIssuerKey(
  issuerName: string,
  issuerKey?: string | null,
): string {
  const fromName = deriveIssuerKeyFromIssuerName(issuerName);
  const explicit = issuerKey?.trim().toLowerCase().replace(/\s+/g, '') ?? '';
  return fromName || explicit;
}
