import { computeHometaxPaymentColumns } from './hometax-payment-columns.util';

describe('computeHometaxPaymentColumns (C-2)', () => {
  it('A02 없음 — A01 (9)=0, (10)=(6)', () => {
    const r = computeHometaxPaymentColumns({
      a01WithholdingTax: 20_000,
      a01LocalTax: 2_000,
      a02WithholdingTax: 0,
      a02LocalTax: 0,
    });
    expect(r.a01.monthlyRefundOffset).toBe(0);
    expect(r.a01.netTax).toBe(20_000);
    expect(r.payment.incomeTaxDue).toBe(20_000);
    expect(r.payment.generalRefundTax).toBe(0);
  });

  it('이영희 — A01(6)=54,270 · A02(6)=△54,270 → 당월 납부 0', () => {
    const r = computeHometaxPaymentColumns({
      a01WithholdingTax: 54_270,
      a01LocalTax: 5_427,
      a02WithholdingTax: -54_270,
      a02LocalTax: -5_427,
    });
    expect(r.a01.monthlyRefundOffset).toBe(54_270);
    expect(r.a01.netTax).toBe(0);
    expect(r.a02.netTax).toBe(0);
    expect(r.a10.netTax).toBe(0);
    expect(r.payment.incomeTaxDue).toBe(0);
    expect(r.payment.generalRefundTax).toBe(0);
    expect(r.payment.localTaxDue).toBe(0);
  });

  it('A01 징수 < A02 환급 — 잔여 (15) 일반환급', () => {
    const r = computeHometaxPaymentColumns({
      a01WithholdingTax: 20_000,
      a01LocalTax: 2_000,
      a02WithholdingTax: -54_270,
      a02LocalTax: -5_427,
    });
    expect(r.a01.monthlyRefundOffset).toBe(20_000);
    expect(r.a01.netTax).toBe(0);
    expect(r.a02.netTax).toBe(-34_270);
    expect(r.payment.incomeTaxDue).toBe(0);
    expect(r.payment.generalRefundTax).toBe(34_270);
    expect(r.payment.generalRefundLocalTax).toBe(3_427);
  });

  it('A02 추가 납부 — A10 net = A01 + A02', () => {
    const r = computeHometaxPaymentColumns({
      a01WithholdingTax: 500_000,
      a01LocalTax: 50_000,
      a02WithholdingTax: 412_875,
      a02LocalTax: 41_288,
    });
    expect(r.a01.monthlyRefundOffset).toBe(0);
    expect(r.a10.netTax).toBe(912_875);
    expect(r.payment.incomeTaxDue).toBe(912_875);
    expect(r.payment.generalRefundTax).toBe(0);
  });
});
