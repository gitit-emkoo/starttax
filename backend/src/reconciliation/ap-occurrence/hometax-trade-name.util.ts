import {
  isNonTradeNamePayloadKey,
  looksLikeBusinessNumberDisplay,
  looksLikeEmail,
  normalizeBusinessNumber,
} from './business-number.util';
import { findColumnIndex } from '../../parsers/utils/parse-field.utils';

function normalizeHeaderKey(v: string): string {
  return v
    .toLowerCase()
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, '')
    .replace(/[^0-9a-z가-힣]/g, '')
    .trim();
}

function isExcludedTradeNameHeader(normalizedHeader: string): boolean {
  return (
    normalizedHeader.includes('이메일') ||
    normalizedHeader.includes('email') ||
    normalizedHeader.includes('메일주소') ||
    normalizedHeader.includes('공급자')
  );
}

function isUsableTradeNameValue(text: string): boolean {
  return (
    Boolean(text) &&
    !looksLikeBusinessNumberDisplay(text) &&
    !looksLikeEmail(text)
  );
}

function isBuyerTradeNameHeader(normalizedHeader: string): boolean {
  return (
    !isExcludedTradeNameHeader(normalizedHeader) &&
    (normalizedHeader === '상호' ||
      normalizedHeader === '상호명' ||
      (normalizedHeader.includes('상호') &&
        (normalizedHeader.includes('공급받는') ||
          normalizedHeader.includes('수취인') ||
          normalizedHeader.includes('구매자'))))
  );
}

/** 매출 세금계산서 — 공급받는자 상호 컬럼 (이메일·공급자상호 제외) */
export function findSalesTradeNameColumnIndex(headers: string[]): number {
  const lower = headers.map((h) => normalizeHeaderKey(h));

  for (const candidate of HOMETAX_SALES_TRADE_NAME_COLUMNS) {
    const normCand = normalizeHeaderKey(candidate);
    const idx = lower.findIndex(
      (h) => !isExcludedTradeNameHeader(h) && h.includes(normCand),
    );
    if (idx >= 0) return idx;
  }

  // 홈택스 「매출 세금계산서 목록」: 공급받는자 사업자번호 바로 다음 열이 상호인 경우가 많음
  const buyerBnIdx = findColumnIndex(headers, HOMETAX_SALES_BUSINESS_NUMBER_COLUMNS);
  if (buyerBnIdx >= 0) {
    for (
      let offset = 1;
      offset <= 4 && buyerBnIdx + offset < lower.length;
      offset += 1
    ) {
      if (isBuyerTradeNameHeader(lower[buyerBnIdx + offset]!)) {
        return buyerBnIdx + offset;
      }
    }
  }

  // 동일 시트에 상호 열이 여러 개면 오른쪽(공급받는자) 열 우선
  let lastIdx = -1;
  for (let i = 0; i < lower.length; i++) {
    if (isBuyerTradeNameHeader(lower[i]!)) {
      lastIdx = i;
    }
  }
  return lastIdx;
}

export function extractSupplierTradeNameFromRawPayload(
  raw: Record<string, unknown> | null | undefined,
): string | null {
  if (!raw) return null;
  for (const key of ['공급자상호', '공급자 상호', '공급자명', '공급자 명']) {
    const value = raw[key];
    if (value == null || value === '') continue;
    const text = String(value).trim();
    if (text && !looksLikeBusinessNumberDisplay(text) && !looksLikeEmail(text)) {
      return text;
    }
  }
  return null;
}

/** 홈택스·세금계산서 엑셀 — 상호 컬럼 (긴/구체적 키 우선) */
export const HOMETAX_TRADE_NAME_COLUMNS = [
  '공급자상호',
  '공급자 상호',
  '공급자명',
  '공급자 명',
  '상호',
  '상호명',
  '거래처',
  '거래처명',
  '공급업체명',
  '법인명',
  '회사명',
];

/** 홈택스·세금계산서 — 대표자명 (통장 적요 매칭용) */
export const HOMETAX_REPRESENTATIVE_COLUMNS = [
  '대표자명',
  '대표자 명',
  '대표자',
  '공급자대표자',
  '공급자 대표자',
  '공급자대표자명',
];

export const HOMETAX_BUSINESS_NUMBER_COLUMNS = [
  '공급자사업자등록번호',
  '공급자 사업자등록번호',
  '공급자등록번호',
  '공급자 등록번호',
  '사업자등록번호',
  '사업자 등록번호',
  '사업자번호',
  'business_number',
];

/** 매출 세금계산서 — 거래처(공급받는자) */
export const HOMETAX_SALES_TRADE_NAME_COLUMNS = [
  '공급받는자상호',
  '공급받는자 상호',
  '공급받는자명',
  '공급받는자 명',
  '수취인상호',
  '수취인 상호',
  '수취인명',
  '구매자상호',
  '구매자 상호',
];

export const HOMETAX_SALES_BUSINESS_NUMBER_COLUMNS = [
  '공급받는자사업자등록번호',
  '공급받는자 사업자등록번호',
  '공급받는자등록번호',
  '공급받는자 등록번호',
  '수취인사업자등록번호',
  '수취인 사업자등록번호',
];

const SALES_TRADE_NAME_PAYLOAD_KEYS = [
  '공급받는자상호',
  '공급받는자 상호',
  '공급받는자명',
  '수취인상호',
  '수취인 상호',
  '수취인명',
];

const SALES_REPRESENTATIVE_PAYLOAD_KEYS = [
  '공급받는자대표자',
  '공급받는자 대표자',
  '공급받는자대표자명',
  '수취인대표자',
  '수취인 대표자',
];

const TRADE_NAME_PAYLOAD_KEYS = [
  '공급자상호',
  '공급자 상호',
  '공급자명',
  '상호',
  '상호명',
  '거래처',
  '거래처명',
];

const REPRESENTATIVE_PAYLOAD_KEYS = [
  '대표자명',
  '대표자 명',
  '대표자',
  '공급자대표자',
  '공급자 대표자',
];

export function extractTradeNameFromRawPayload(
  raw: Record<string, unknown> | null | undefined,
): string | null {
  if (!raw) return null;

  for (const key of TRADE_NAME_PAYLOAD_KEYS) {
    const value = raw[key];
    if (value == null || value === '') continue;
    const text = String(value).trim();
    if (text && !looksLikeBusinessNumberDisplay(text)) {
      return text;
    }
  }

  for (const [key, value] of Object.entries(raw)) {
    const normalizedKey = key.replace(/\s+/g, '');
    if (
      !normalizedKey.includes('상호') &&
      !normalizedKey.includes('거래처') &&
      !normalizedKey.includes('업체명')
    ) {
      continue;
    }
    if (normalizedKey.includes('사업자') || normalizedKey.includes('등록번호')) {
      continue;
    }
    const text = String(value ?? '').trim();
    if (text && !looksLikeBusinessNumberDisplay(text)) {
      return text;
    }
  }

  return null;
}

export function extractRepresentativeFromRawPayload(
  raw: Record<string, unknown> | null | undefined,
): string | null {
  if (!raw) return null;

  for (const key of REPRESENTATIVE_PAYLOAD_KEYS) {
    const value = raw[key];
    if (value == null || value === '') continue;
    const text = String(value).trim();
    if (text.length >= 2 && !looksLikeBusinessNumberDisplay(text)) {
      return text;
    }
  }

  for (const key of HOMETAX_REPRESENTATIVE_COLUMNS) {
    const value = raw[key];
    if (value == null || value === '') continue;
    const text = String(value).trim();
    if (text.length >= 2 && !looksLikeBusinessNumberDisplay(text)) {
      return text;
    }
  }

  for (const [key, value] of Object.entries(raw)) {
    const normalizedKey = key.replace(/\s+/g, '');
    if (!normalizedKey.includes('대표')) continue;
    if (normalizedKey.includes('사업자') || normalizedKey.includes('등록')) {
      continue;
    }
    const text = String(value ?? '').trim();
    if (text.length >= 2 && !looksLikeBusinessNumberDisplay(text)) {
      return text;
    }
  }

  return null;
}

export function extractSalesTradeNameFromRawPayload(
  raw: Record<string, unknown> | null | undefined,
): string | null {
  if (!raw) return null;
  const supplierTradeName = extractSupplierTradeNameFromRawPayload(raw);

  for (const key of SALES_TRADE_NAME_PAYLOAD_KEYS) {
    const value = raw[key];
    if (value == null || value === '') continue;
    const text = String(value).trim();
    if (isUsableTradeNameValue(text)) {
      return text;
    }
  }

  for (const key of HOMETAX_SALES_TRADE_NAME_COLUMNS) {
    const value = raw[key];
    if (value == null || value === '') continue;
    const text = String(value).trim();
    if (isUsableTradeNameValue(text)) {
      return text;
    }
  }

  for (const [key, value] of Object.entries(raw)) {
    if (isNonTradeNamePayloadKey(key)) continue;
    const normalizedKey = key.replace(/\s+/g, '');
    if (normalizedKey.includes('공급자')) continue;
    if (
      normalizedKey === '상호' ||
      normalizedKey === '상호명' ||
      normalizedKey.includes('공급받는') ||
      normalizedKey.includes('수취인') ||
      normalizedKey.includes('구매자')
    ) {
      if (normalizedKey.includes('사업자') || normalizedKey.includes('등록번호')) {
        continue;
      }
      const text = String(value ?? '').trim();
      if (isUsableTradeNameValue(text)) {
        return text;
      }
    }
  }

  return null;
}

export function extractSalesRepresentativeFromRawPayload(
  raw: Record<string, unknown> | null | undefined,
): string | null {
  if (!raw) return null;

  for (const key of SALES_REPRESENTATIVE_PAYLOAD_KEYS) {
    const value = raw[key];
    if (value == null || value === '') continue;
    const text = String(value).trim();
    if (text.length >= 2 && !looksLikeBusinessNumberDisplay(text)) {
      return text;
    }
  }

  for (const [key, value] of Object.entries(raw)) {
    const normalizedKey = key.replace(/\s+/g, '');
    if (!normalizedKey.includes('대표')) continue;
    if (
      !normalizedKey.includes('공급받는') &&
      !normalizedKey.includes('수취인')
    ) {
      continue;
    }
    if (normalizedKey.includes('사업자') || normalizedKey.includes('등록')) {
      continue;
    }
    const text = String(value ?? '').trim();
    if (text.length >= 2 && !looksLikeBusinessNumberDisplay(text)) {
      return text;
    }
  }

  return null;
}

export function resolveTradeNameForArRow(params: {
  merchantCell: string;
  businessNumberCell?: string;
  rawPayload: Record<string, unknown>;
}): { tradeName: string; businessNumber: string | null } {
  const supplierTradeName = extractSupplierTradeNameFromRawPayload(
    params.rawPayload,
  );
  let tradeName = params.merchantCell.trim();
  let businessNumber =
    normalizeBusinessNumber(params.businessNumberCell) ??
    normalizeBusinessNumber(params.merchantCell);

  const fromPayload = extractSalesTradeNameFromRawPayload(params.rawPayload);
  if (fromPayload) {
    if (
      (looksLikeBusinessNumberDisplay(tradeName) || looksLikeEmail(tradeName)) &&
      !businessNumber
    ) {
      businessNumber = normalizeBusinessNumber(tradeName);
    }
    tradeName = fromPayload;
  } else if (supplierTradeName && tradeName === supplierTradeName) {
    tradeName = '';
  } else if (
    looksLikeBusinessNumberDisplay(tradeName) ||
    looksLikeEmail(tradeName)
  ) {
    tradeName = '';
  }

  const rawBn =
    params.rawPayload['공급받는자사업자등록번호'] ??
    params.rawPayload['수취인사업자등록번호'] ??
    params.rawPayload['공급받는자등록번호'];
  businessNumber =
    businessNumber ?? normalizeBusinessNumber(rawBn);

  if (!tradeName && businessNumber) {
    tradeName = '미확인 거래처';
  }

  return { tradeName, businessNumber };
}

export function resolveTradeNameForApRow(params: {
  merchantCell: string;
  businessNumberCell?: string;
  rawPayload: Record<string, unknown>;
}): { tradeName: string; businessNumber: string | null } {
  let tradeName = params.merchantCell.trim();
  let businessNumber =
    normalizeBusinessNumber(params.businessNumberCell) ??
    normalizeBusinessNumber(params.merchantCell);

  const fromPayload = extractTradeNameFromRawPayload(params.rawPayload);
  if (fromPayload) {
    if (looksLikeBusinessNumberDisplay(tradeName) && !businessNumber) {
      businessNumber = normalizeBusinessNumber(tradeName);
    }
    tradeName = fromPayload;
  } else if (looksLikeBusinessNumberDisplay(tradeName)) {
    tradeName = '';
  }

  if (!tradeName && businessNumber) {
    tradeName = '미확인 거래처';
  }

  return { tradeName, businessNumber };
}

export function resolveArDisplayMerchantName(params: {
  merchantName: string;
  vendorTradeName?: string | null;
  rawPayload?: Record<string, unknown> | null;
}): string {
  const vendorName = params.vendorTradeName?.trim();
  if (vendorName && !looksLikeBusinessNumberDisplay(vendorName)) {
    return vendorName;
  }

  const fromPayload = extractSalesTradeNameFromRawPayload(
    params.rawPayload ?? undefined,
  );
  if (fromPayload) return fromPayload;

  if (
    !looksLikeBusinessNumberDisplay(params.merchantName) &&
    !looksLikeEmail(params.merchantName)
  ) {
    return params.merchantName;
  }

  return params.merchantName;
}

export function resolveApDisplayMerchantName(params: {
  merchantName: string;
  vendorTradeName?: string | null;
  rawPayload?: Record<string, unknown> | null;
}): string {
  const vendorName = params.vendorTradeName?.trim();
  if (vendorName && !looksLikeBusinessNumberDisplay(vendorName)) {
    return vendorName;
  }

  const fromPayload = extractTradeNameFromRawPayload(
    params.rawPayload ?? undefined,
  );
  if (fromPayload) return fromPayload;

  if (!looksLikeBusinessNumberDisplay(params.merchantName)) {
    return params.merchantName;
  }

  return params.merchantName;
}
