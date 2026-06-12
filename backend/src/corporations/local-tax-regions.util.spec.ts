import {
  buildLocalTaxVendorAliases,
} from '../payroll/vendor/payroll-vendor.constants';
import {
  isLocalTaxSigunguRequired,
  resolveLocalTaxAuthority,
} from './local-tax-regions.util';

describe('local tax authority resolution', () => {
  it('서울 — 구 단위 유지', () => {
    expect(resolveLocalTaxAuthority('서울특별시 동작구')).toBe('서울특별시 동작구');
    expect(isLocalTaxSigunguRequired('서울특별시')).toBe(true);
  });

  it('광역시 — 시 단위로 정규화', () => {
    expect(resolveLocalTaxAuthority('대구광역시')).toBe('대구광역시');
    expect(resolveLocalTaxAuthority('대구광역시 중구')).toBe('대구광역시');
    expect(resolveLocalTaxAuthority('인천광역시 남동구')).toBe('인천광역시');
    expect(resolveLocalTaxAuthority('부산광역시 해운대구')).toBe('부산광역시');
    expect(isLocalTaxSigunguRequired('대구광역시')).toBe(false);
  });

  it('도 지역 — 시/군/구 단위 유지', () => {
    expect(resolveLocalTaxAuthority('경기도 화성시')).toBe('경기도 화성시');
    expect(resolveLocalTaxAuthority('전북특별자치도 군산시')).toBe('전북특별자치도 군산시');
    expect(resolveLocalTaxAuthority('경기도 수원시 장안구')).toBe('경기도 수원시 장안구');
  });

  it('세종 — 시 단위', () => {
    expect(resolveLocalTaxAuthority('세종특별자치시')).toBe('세종특별자치시');
  });
});

describe('local tax vendor aliases', () => {
  it('광역시 — ○○시청 별칭', () => {
    const aliases = buildLocalTaxVendorAliases('대구광역시');
    expect(aliases).toContain('대구시청');
    expect(aliases).toContain('대구광역시청');
  });

  it('서울 — ○○구청 별칭', () => {
    const aliases = buildLocalTaxVendorAliases('서울특별시 동작구');
    expect(aliases).toContain('동작구청');
  });

  it('도 — ○○시청 별칭', () => {
    const aliases = buildLocalTaxVendorAliases('경기도 화성시');
    expect(aliases).toContain('화성시청');
  });
});
