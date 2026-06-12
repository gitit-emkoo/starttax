import * as data from './local-tax-regions.json';

export type LocalTaxRegion = { sido: string; sigunguList: string[] };

export const LOCAL_TAX_REGIONS: LocalTaxRegion[] = data.regions;

export const LOCAL_TAX_METRO_CITY_ONLY_SIDO = new Set([
  '부산광역시',
  '대구광역시',
  '인천광역시',
  '광주광역시',
  '대전광역시',
  '울산광역시',
]);

export function listLocalTaxSido(): string[] {
  return LOCAL_TAX_REGIONS.map((r) => r.sido);
}

export function listLocalTaxSigungu(sido: string): string[] {
  const region = LOCAL_TAX_REGIONS.find((r) => r.sido === sido);
  return region?.sigunguList ?? [];
}

export function isLocalTaxSigunguRequired(sido: string): boolean {
  if (LOCAL_TAX_METRO_CITY_ONLY_SIDO.has(sido)) return false;
  if (sido === '세종특별자치시') return false;
  return listLocalTaxSigungu(sido).length > 0;
}

export function formatLocalTaxSigungu(sido: string, sigungu: string): string {
  if (!sigungu || sigungu.length === 0) return sido;
  return `${sido} ${sigungu}`;
}

export function flattenLocalTaxSelectionOptions(): string[] {
  const out: string[] = [];
  for (const r of LOCAL_TAX_REGIONS) {
    if (!isLocalTaxSigunguRequired(r.sido)) {
      out.push(r.sido);
    } else {
      for (const s of r.sigunguList) out.push(formatLocalTaxSigungu(r.sido, s));
    }
  }
  return out;
}

export function flattenLocalTaxAuthorityOptions(): string[] {
  const out = new Set<string>();
  for (const selection of flattenLocalTaxSelectionOptions()) {
    out.add(resolveLocalTaxAuthority(selection));
  }
  return [...out];
}

export function isValidLocalTaxSigungu(value: string): boolean {
  const trimmed = value.trim();
  return (
    flattenLocalTaxSelectionOptions().includes(trimmed) ||
    flattenLocalTaxAuthorityOptions().includes(trimmed)
  );
}

export function resolveLocalTaxAuthority(selection: string): string {
  const trimmed = selection.trim();
  const parsed = parseLocalTaxSigungu(trimmed);
  if (!parsed) return trimmed;
  if (!isLocalTaxSigunguRequired(parsed.sido)) return parsed.sido;
  return formatLocalTaxSigungu(parsed.sido, parsed.sigungu);
}

export function shortSidoLabel(sido: string): string {
  return sido
    .replace(/특별자치도$/, '')
    .replace(/특별자치시$/, '')
    .replace(/특별시$/, '')
    .replace(/광역시$/, '')
    .replace(/도$/, '');
}

export function parseLocalTaxSigungu(value: string): { sido: string; sigungu: string } | null {
  const trimmed = value.trim();
  for (const r of LOCAL_TAX_REGIONS) {
    if (trimmed === r.sido) return { sido: r.sido, sigungu: '' };
    for (const s of r.sigunguList) {
      if (trimmed === formatLocalTaxSigungu(r.sido, s)) return { sido: r.sido, sigungu: s };
    }
  }
  return null;
}

export function flattenLocalTaxSigunguOptions(): string[] {
  return flattenLocalTaxSelectionOptions();
}
