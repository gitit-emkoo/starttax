import {
  deriveIssuerKeyFromIssuerName,
  resolvePaymentCardIssuerKey,
} from './payment-card-issuer.util';

describe('payment-card-issuer.util', () => {
  it('derives 우리 from 우리카드', () => {
    expect(deriveIssuerKeyFromIssuerName('우리카드')).toBe('우리');
  });

  it('derives 현대 from 현대카드', () => {
    expect(deriveIssuerKeyFromIssuerName('현대카드')).toBe('현대');
  });

  it('prefers name-derived key over legacy explicit key on save', () => {
    expect(resolvePaymentCardIssuerKey('우리카드', '우리신용')).toBe('우리');
  });
});
