/** 화면/셀 값이 이메일 주소 형태인지 */
export function looksLikeEmail(raw: unknown): boolean {
  if (raw == null) return false;
  const text = String(raw).trim();
  if (!text.includes('@')) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+/.test(text);
}

/** 홈택스 raw 키가 이메일·연락처 등 상호가 아닌 컬럼인지 */
export function isNonTradeNamePayloadKey(key: string): boolean {
  const normalizedKey = key.replace(/\s+/g, '').toLowerCase();
  return (
    normalizedKey.includes('이메일') ||
    normalizedKey.includes('email') ||
    normalizedKey.includes('메일주소') ||
    normalizedKey.includes('전화') ||
    normalizedKey.includes('휴대') ||
    normalizedKey.includes('팩스') ||
    normalizedKey.includes('fax')
  );
}

/** 화면/셀 값이 사업자번호 형태인지 (10자리, 하이픈 허용) */
export function looksLikeBusinessNumberDisplay(raw: unknown): boolean {
  if (raw == null) return false;
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length !== 10) return false;
  const trimmed = String(raw).trim();
  return (
    /^\d{3}-\d{2}-\d{5}$/.test(trimmed) ||
    /^\d{10}$/.test(trimmed) ||
    digits.length === 10
  );
}

/** 사업자등록번호 정규화 — 10자리 숫자만 허용 */
export function normalizeBusinessNumber(raw: unknown): string | null {
  if (raw == null) {
    return null;
  }
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length !== 10) {
    return null;
  }
  return digits;
}

export function formatBusinessNumber(digits: string): string {
  if (digits.length !== 10) {
    return digits;
  }
  return `${digits.slice(0, 3)}-${digits.slice(3, 5)}-${digits.slice(5)}`;
}
