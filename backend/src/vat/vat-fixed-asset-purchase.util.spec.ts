import {
  resolvePurchaseTaxInvoiceBucket,
  isFixedAssetPurchaseAccount,
} from './vat-fixed-asset-purchase.util';

describe('vat-fixed-asset-purchase.util', () => {
  it('비품 → (11)', () => {
    expect(isFixedAssetPurchaseAccount('비품')).toBe(true);
    expect(resolvePurchaseTaxInvoiceBucket('비품')).toBe('11');
  });

  it('일반 비용 계정 → (10)', () => {
    expect(resolvePurchaseTaxInvoiceBucket('소모품비')).toBe('10');
    expect(resolvePurchaseTaxInvoiceBucket(null)).toBe('10');
  });
});
