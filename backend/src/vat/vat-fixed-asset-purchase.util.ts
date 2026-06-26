/** 회계 확정 accountTitle → 별지 (11) 고정자산 매입 (docs/05 §8, docs/30 §6-4) */
export const VAT_FIXED_ASSET_PURCHASE_ACCOUNT_TITLES = new Set(['비품']);

export function isFixedAssetPurchaseAccount(
  accountTitle: string | null | undefined,
): boolean {
  if (!accountTitle) {
    return false;
  }
  return VAT_FIXED_ASSET_PURCHASE_ACCOUNT_TITLES.has(accountTitle.trim());
}

export function resolvePurchaseTaxInvoiceBucket(
  accountTitle: string | null | undefined,
): '10' | '11' {
  return isFixedAssetPurchaseAccount(accountTitle) ? '11' : '10';
}
