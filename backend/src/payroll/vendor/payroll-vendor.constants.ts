/** 급여·4대보험·원천세 시스템 거래처 (회사별 Vendor 시드) */
export const PAYROLL_SYSTEM_VENDOR_KEYS = [
  'NPS',
  'NHIS',
  'COMWEL',
  'NTS',
  'LOCAL_TAX',
] as const;

export type PayrollSystemVendorKey = (typeof PAYROLL_SYSTEM_VENDOR_KEYS)[number];

export type PayrollSystemVendorDef = {
  key: PayrollSystemVendorKey;
  tradeName: string;
  businessNumber: string;
  aliases: string[];
};

export const PAYROLL_SYSTEM_VENDOR_DEFS: Record<
  PayrollSystemVendorKey,
  Omit<PayrollSystemVendorDef, 'key'>
> = {
  NPS: {
    tradeName: '국민연금공단',
    businessNumber: 'SYS-PAYROLL-NPS',
    aliases: ['국민연금', '국민연금공단', '연금공단'],
  },
  NHIS: {
    tradeName: '국민건강보험공단',
    businessNumber: 'SYS-PAYROLL-NHIS',
    aliases: ['건강보험', '국민건강보험', '국민건강보험공단', '장기요양'],
  },
  COMWEL: {
    tradeName: '근로복지공단',
    businessNumber: 'SYS-PAYROLL-COMWEL',
    aliases: ['근로복지공단', '고용보험', '산재보험', '고용산재'],
  },
  NTS: {
    tradeName: '국세청',
    businessNumber: 'SYS-PAYROLL-NTS',
    aliases: ['국세청', '원천세', '소득세'],
  },
  LOCAL_TAX: {
    tradeName: '',
    businessNumber: 'SYS-PAYROLL-LOCAL',
    aliases: ['지방세', '지방소득세'],
  },
};

export function buildLocalTaxVendorTradeName(localTaxAuthority: string): string {
  return localTaxAuthority.trim();
}

const METRO_CITY_SHORT: Record<string, string> = {
  '부산광역시': '부산',
  '대구광역시': '대구',
  '인천광역시': '인천',
  '광주광역시': '광주',
  '대전광역시': '대전',
  '울산광역시': '울산',
};

/** 통장 적요 매칭용 — 과세 관할 기준 별칭 */
export function buildLocalTaxVendorAliases(authority: string): string[] {
  const trimmed = authority.trim();
  const out = new Set<string>(['지방세', '지방소득세', trimmed, `${trimmed}청`]);

  const metroShort = METRO_CITY_SHORT[trimmed];
  if (metroShort) {
    out.add(`${metroShort}시청`);
  }

  if (trimmed.startsWith('서울특별시 ')) {
    const gu = trimmed.slice('서울특별시 '.length);
    if (gu) out.add(`${gu}청`);
  }

  const doMatch = trimmed.match(/^(.+?(?:도|특별자치도)) (.+)$/);
  if (doMatch?.[2]) {
    out.add(`${doMatch[2]}청`);
  }

  return [...out];
}

export function employeeVendorBusinessNumber(employeeId: string): string {
  return `EMP-${employeeId}`;
}
