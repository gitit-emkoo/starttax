import {
  TransactionProcessingKind,
  TransactionSourceType,
} from '@prisma/client';
import {
  buildSelfPurchaseExclusionWarning,
  isPurchaseTaxInvoiceRow,
  isSelfPurchaseApRow,
} from './vat-self-purchase-exclusion.util';

describe('vat-self-purchase-exclusion.util', () => {
  const corpBn = '8498102606';

  it('AP + HOMETAX_EXCEL, 공급자=법인 → 자기거래', () => {
    expect(
      isSelfPurchaseApRow(
        {
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          vendorBusinessNumber: '849-81-02606',
        },
        corpBn,
      ),
    ).toBe(true);
  });

  it('종이 세금계산서 매입도 동일 규칙', () => {
    expect(
      isSelfPurchaseApRow(
        {
          processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
          sourceType: TransactionSourceType.PAPER_TAX_INVOICE,
          vendorBusinessNumber: corpBn,
        },
        corpBn,
      ),
    ).toBe(true);
  });

  it('공급자 사업자번호 다르면 제외 안 함', () => {
    expect(
      isSelfPurchaseApRow(
        {
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          vendorBusinessNumber: '1234567890',
        },
        corpBn,
      ),
    ).toBe(false);
  });

  it('vendorBusinessNumber 없으면 제외 안 함', () => {
    expect(
      isSelfPurchaseApRow(
        {
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          vendorBusinessNumber: null,
        },
        corpBn,
      ),
    ).toBe(false);
  });

  it('법인 사업자번호 없으면 제외 안 함', () => {
    expect(
      isSelfPurchaseApRow(
        {
          processingKind: TransactionProcessingKind.AP_OCCURRENCE,
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          vendorBusinessNumber: corpBn,
        },
        null,
      ),
    ).toBe(false);
  });

  it('카드 매입은 대상 아님', () => {
    expect(
      isPurchaseTaxInvoiceRow({
        processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
        sourceType: TransactionSourceType.CARD_CSV,
      }),
    ).toBe(false);
  });

  it('매출 AR은 대상 아님', () => {
    expect(
      isSelfPurchaseApRow(
        {
          processingKind: TransactionProcessingKind.AR_OCCURRENCE,
          sourceType: TransactionSourceType.HOMETAX_EXCEL,
          vendorBusinessNumber: corpBn,
        },
        corpBn,
      ),
    ).toBe(false);
  });

  it('경고 문구', () => {
    expect(buildSelfPurchaseExclusionWarning(3)).toContain('3건');
  });
});
