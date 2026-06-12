import { normalizeMerchant } from './merchant-normalizer';

describe('normalizeMerchant', () => {
  it('maps (주)케이티, KT, 케이티 to KT canonical', () => {
    for (const name of ['(주)케이티', 'KT', '케이티']) {
      const n = normalizeMerchant(name);
      expect(n.canonical).toBe('KT');
    }
  });

  it('maps AWS variants', () => {
    const n = normalizeMerchant('(주)아마존웹서비스');
    expect(n.canonical).toBe('AWS');
  });

  it('splits coupang vs coupang biz', () => {
    expect(normalizeMerchant('쿠팡비즈').canonical).toBe('COUPANG_BIZ');
    expect(normalizeMerchant('쿠팡').canonical).toBe('COUPANG');
  });
});
