import { TransactionSourceType } from '@prisma/client';
import { classifyCardSettlementCandidate } from './card-settlement.classifier';

describe('classifyCardSettlementCandidate', () => {
  it('flags bank card payment keywords', () => {
    const result = classifyCardSettlementCandidate({
      sourceType: TransactionSourceType.BANK_CSV,
      merchantName: '신한카드대금',
      amount: -800_000,
    });
    expect(result.isCandidate).toBe(true);
    expect(result.settlementAmount).toBe(800_000);
  });

  it('rejects payroll transfers', () => {
    const result = classifyCardSettlementCandidate({
      sourceType: TransactionSourceType.BANK_CSV,
      merchantName: '급여이체',
      amount: -3_000_000,
    });
    expect(result.isCandidate).toBe(false);
  });

  it('ignores card usage csv', () => {
    const result = classifyCardSettlementCandidate({
      sourceType: TransactionSourceType.CARD_CSV,
      merchantName: '스타벅스',
      amount: 12_000,
    });
    expect(result.isCandidate).toBe(false);
  });
});
