import { VatFilingKind, VatFilingStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import {
  applyOtherSalesToAmounts,
  assertCanUpdateOtherSales,
  normalizeOtherSalesAmounts,
} from './vat-other-sales.util';

const baseAmounts = {
  salesTaxInvoiceSupply: 10_230_000,
  salesTaxInvoiceVat: 1_023_000,
  cardSalesSupply: 0,
  cardSalesVat: 0,
  otherSalesSupply: 0,
  otherSalesVat: 0,
  outputVatTotal: 1_023_000,
  purchaseInvoiceVat: 552_510,
  purchaseFixedAssetVat: 370_000,
  purchaseCardVat: 111_987,
  nonDeductibleVat: 0,
  inputVatDeductible: 1_034_497,
  primaryNetVat: -11_497,
};

describe('vat-other-sales.util', () => {
  it('normalize — 0 허용', () => {
    expect(normalizeOtherSalesAmounts({ supplyAmount: 0, vatAmount: 0 })).toEqual({
      supplyAmount: 0,
      vatAmount: 0,
    });
  });

  it('normalize — 한쪽만 0이면 거부', () => {
    expect(() =>
      normalizeOtherSalesAmounts({ supplyAmount: 1000, vatAmount: 0 }),
    ).toThrow(AppException);
  });

  it('applyOtherSalesToAmounts — KWCC (4) 반영', () => {
    const adjusted = applyOtherSalesToAmounts(baseAmounts, {
      supplyAmount: 3_486_257,
      vatAmount: 348_623,
    });
    expect(adjusted.outputVatTotal).toBe(1_371_623);
    expect(adjusted.primaryNetVat).toBe(337_126);
    expect(adjusted.otherSalesSupply).toBe(3_486_257);
    expect(adjusted.otherSalesVat).toBe(348_623);
  });

  it('확정 신고만 허용', () => {
    expect(() =>
      assertCanUpdateOtherSales({
        kind: VatFilingKind.PROVISIONAL_H1,
        status: VatFilingStatus.REVIEWING,
        preparedAt: new Date(),
      }),
    ).toThrow(AppException);

    expect(() =>
      assertCanUpdateOtherSales({
        kind: VatFilingKind.FINAL_H1,
        status: VatFilingStatus.FILED,
        preparedAt: new Date(),
      }),
    ).toThrow(AppException);
  });
});
