/**
 * canonical key → 추가 키워드( compact substring )
 * normalize 후 canonical이 설정되면 whitelist/greylist에서 canonical 우선 매칭
 */
export const MERCHANT_ALIAS_ENTRIES: {
  canonical: string;
  patterns: string[];
}[] = [
  { canonical: 'KT', patterns: ['KT', '케이티', 'KTF', 'KT텔레콤'] },
  { canonical: 'SKT', patterns: ['SKT', 'SK텔레콤', '에스케이텔레콤'] },
  { canonical: 'LGUPLUS', patterns: ['LGU', 'LGU+', 'LG유플러스', '유플러스'] },
  { canonical: 'AWS', patterns: ['AWS', 'AMAZONWEBSERVICES', '아마존웹서비스'] },
  { canonical: 'NHNCLOUD', patterns: ['NHNCLOUD', 'NHN클라우드', 'TOAST'] },
  { canonical: 'NAVERCLOUD', patterns: ['NAVERCLOUD', '네이버클라우드', 'NCP'] },
  { canonical: 'GOOGLEADS', patterns: ['GOOGLEADS', 'GOOGLEAD', '구글광고'] },
  { canonical: 'METAADS', patterns: ['METAADS', 'FACEBOOKAD', '페이스북광고', '인스타광고'] },
  { canonical: 'NAVERADS', patterns: ['NAVERADS', '네이버광고', '검색광고'] },
  { canonical: 'KAKAOADS', patterns: ['KAKAOADS', '카카오광고', '카카오모먼트'] },
  { canonical: 'COUPANG_BIZ', patterns: ['COUPANGBIZ', '쿠팡비즈'] },
  { canonical: 'COUPANG', patterns: ['COUPANG', '쿠팡'] },
  { canonical: 'NOTION', patterns: ['NOTION', '노션'] },
  { canonical: 'SLACK', patterns: ['SLACK'] },
  { canonical: 'FIGMA', patterns: ['FIGMA', '피그마'] },
  { canonical: 'GITHUB', patterns: ['GITHUB', '깃허브', '깃헙'] },
  { canonical: 'OPENAI', patterns: ['OPENAI', 'CHATGPT'] },
  { canonical: 'GS25', patterns: ['GS25', '지에스25'] },
  { canonical: 'CU', patterns: ['CU', '씨유'] },
  { canonical: 'STARBUCKS', patterns: ['STARBUCKS', '스타벅스'] },
];

export function resolveCanonical(compact: string): string | null {
  for (const entry of MERCHANT_ALIAS_ENTRIES) {
    for (const pattern of entry.patterns) {
      const p = pattern.toUpperCase().replace(/\s+/g, '');
      // compact ⊇ pattern 만 허용 (쿠팡 → 쿠팡비즈 오매칭 방지)
      if (compact.includes(p)) {
        return entry.canonical;
      }
    }
  }
  return null;
}

/** 쿠팡비즈 canonical 우선 (일반 쿠팡보다 먼저 검사) */
export function resolveCanonicalWithPriority(compact: string): string | null {
  if (
    compact.includes('COUPANGBIZ') ||
    compact.includes('쿠팡비즈'.replace(/\s+/g, ''))
  ) {
    return 'COUPANG_BIZ';
  }
  return resolveCanonical(compact);
}
