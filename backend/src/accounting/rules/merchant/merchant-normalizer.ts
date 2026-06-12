import { resolveCanonicalWithPriority } from './merchant-alias.registry';
import { NormalizedMerchant } from './merchant-normalizer.types';

const CORP_PREFIX =
  /^\s*(\(주\)|주식회사|㈜|（주）|\(유\)|유한회사|사단법인|재단법인)\s*/i;

export function normalizeMerchant(merchantName: string): NormalizedMerchant {
  let display = merchantName.trim().normalize('NFC');
  while (CORP_PREFIX.test(display)) {
    display = display.replace(CORP_PREFIX, '').trim();
  }
  display = display.replace(/[*·•]/g, ' ').replace(/\s+/g, ' ').trim();

  const compact = display.toUpperCase().replace(/[^A-Z0-9가-힣]/g, '');
  const canonical = resolveCanonicalWithPriority(compact);

  return {
    original: merchantName,
    display,
    compact,
    canonical,
  };
}

export function compactIncludes(
  merchant: NormalizedMerchant,
  keywords: string[],
): boolean {
  const hay = merchant.canonical ?? merchant.compact;
  return keywords.some((k) => {
    const needle = k.toUpperCase().replace(/[^A-Z0-9가-힣]/g, '');
    return hay.includes(needle) || merchant.compact.includes(needle);
  });
}
