import { buildSimpleBusinessHometaxPayload } from './payment-statement-hometax-payload.util';

describe('buildSimpleBusinessHometaxPayload', () => {
  it('홈택스 화면 라벨 기준 수취인·합계 필드를 만든다', () => {
    const payload = buildSimpleBusinessHometaxPayload({
      paymentYear: 2026,
      paymentMonth: 5,
      filingYear: 2026,
      filingMonth: 6,
      totalPayment: 1_000_000n,
      withholdingTax: 33_000n,
      payeeCount: 1,
      lines: [
        {
          payeeName: '김프리',
          businessRegistrationNumber: '1234567890',
          paymentDate: new Date('2026-05-31T00:00:00.000Z'),
          grossAmount: 1_000_000n,
          withholdingTax: 33_000n,
        },
      ],
    });

    expect(payload.formSelection).toBe('간이지급명세서(거주자의 사업소득)');
    expect(
      payload.setupLines.find((line) => line.label === '지급연도-지급월')?.value,
    ).toBe('2026년 05월');
    expect(
      payload.summaryLines.find((line) => line.label === '총 인원')?.value,
    ).toBe('1명');
    expect(
      payload.payeeBlocks[0]?.fields.find((f) => f.label === '지급액')?.value,
    ).toBe('1000000원');
    expect(
      payload.payeeBlocks[0]?.fields.find((f) => f.label === '세율')?.value,
    ).toBe('3 %');
    expect(
      payload.payeeBlocks[0]?.fields.find((f) => f.label === '계')?.value,
    ).toBe('33000원');
    expect(payload.totalIncomeTax).toBe('30000');
    expect(payload.totalLocalTax).toBe('3000');
  });
});
