import { BillingCycleKind } from '@prisma/client';
import {
  buildPayableSubAccountTitle,
  resolveIssuerBillingPreset,
} from './card-billing-preset.util';
import { inferPaymentDayFromDates } from './card-billing-inference.util';

describe('card-billing-preset.util', () => {
  it('resolves Samsung billing preset', () => {
    const preset = resolveIssuerBillingPreset('삼성');
    expect(preset?.billingCycleKind).toBe(
      BillingCycleKind.MONTH_START_TO_NEXT,
    );
    expect(preset?.billingCycleStartDay).toBe(10);
    expect(preset?.paymentDayOfMonth).toBe(25);
  });

  it('builds payable sub-account from issuer name', () => {
    expect(buildPayableSubAccountTitle('우리')).toBe('우리카드');
    expect(buildPayableSubAccountTitle('우리카드')).toBe('우리카드');
  });
});

describe('card-billing-inference.util', () => {
  it('infers modal payment day from bank history', () => {
    const dates = [
      new Date('2026-05-25T00:00:00.000Z'),
      new Date('2026-04-25T00:00:00.000Z'),
      new Date('2026-03-26T00:00:00.000Z'),
    ];
    const result = inferPaymentDayFromDates(dates);
    expect(result?.paymentDayOfMonth).toBe(25);
    expect(result?.sampleCount).toBe(3);
  });
});
