import {
  JournalLineSide,
  TransactionProcessingKind,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import {
  buildArOccurrenceJournalEntryPlan,
  resolveCounterAccount,
} from './journal-entry.builder';

describe('resolveCounterAccount (AR)', () => {
  it('AR_OCCURRENCE → 매출채권', () => {
    expect(
      resolveCounterAccount(
        TransactionSourceType.TAX_INVOICE,
        TransactionProcessingKind.AR_OCCURRENCE,
      ),
    ).toBe('매출채권');
  });
});

describe('buildArOccurrenceJournalEntryPlan', () => {
  const arTx = {
    id: 'tx-ar',
    corporationId: 'c1',
    transactionDate: new Date('2026-06-05'),
    merchantName: '고객사',
    amount: 1100000,
    vatAmount: 100000,
    sourceType: TransactionSourceType.TAX_INVOICE,
    processingKind: TransactionProcessingKind.AR_OCCURRENCE,
    vendorId: 'vendor-1',
    accountTitle: '서비스매출',
    subAccountTitle: '플랫폼매출',
    vatStatus: VatStatus.DEDUCTIBLE,
  };

  it('차변 매출채권 / 대변 매출+부가세예수금', () => {
    const plan = buildArOccurrenceJournalEntryPlan(arTx as never);
    expect(plan.lines).toHaveLength(3);
    expect(plan.lines[0]).toMatchObject({
      accountTitle: '매출채권',
      side: JournalLineSide.DEBIT,
      amount: 1100000,
    });
    expect(plan.lines[1]).toMatchObject({
      accountTitle: '서비스매출',
      side: JournalLineSide.CREDIT,
      amount: 1000000,
    });
    expect(plan.lines[2]).toMatchObject({
      accountTitle: '부가세예수금',
      side: JournalLineSide.CREDIT,
      amount: 100000,
    });
  });
});
