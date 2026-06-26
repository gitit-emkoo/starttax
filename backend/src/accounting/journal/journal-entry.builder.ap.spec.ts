import {
  JournalLineSide,
  TransactionProcessingKind,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import {
  buildJournalEntryPlan,
  resolveCounterAccount,
} from './journal-entry.builder';

describe('resolveCounterAccount (AP)', () => {
  it('AP_OCCURRENCE → 미지급금', () => {
    expect(
      resolveCounterAccount(
        TransactionSourceType.TAX_INVOICE,
        TransactionProcessingKind.AP_OCCURRENCE,
      ),
    ).toBe('미지급금');
  });

  it('TAX_INVOICE source → 미지급금 (processingKind 없어도)', () => {
    expect(resolveCounterAccount(TransactionSourceType.TAX_INVOICE)).toBe(
      '미지급금',
    );
  });

  it('HOMETAX_EXCEL source → 미지급금', () => {
    expect(resolveCounterAccount(TransactionSourceType.HOMETAX_EXCEL)).toBe(
      '미지급금',
    );
  });

  it('CASH_RECEIPT source → 미지급금', () => {
    expect(resolveCounterAccount(TransactionSourceType.CASH_RECEIPT)).toBe(
      '미지급금',
    );
  });

  it('CASH_RECEIPT AP_OCCURRENCE → 미지급금', () => {
    expect(
      resolveCounterAccount(
        TransactionSourceType.CASH_RECEIPT,
        TransactionProcessingKind.AP_OCCURRENCE,
      ),
    ).toBe('미지급금');
  });

  it('PAPER_TAX_INVOICE → 가수금 (D-1 범위 밖)', () => {
    expect(resolveCounterAccount(TransactionSourceType.PAPER_TAX_INVOICE)).toBe(
      '가수금',
    );
  });
});

describe('buildJournalEntryPlan (AP)', () => {
  const apTx = {
    id: 'tx-ap',
    corporationId: 'c1',
    transactionDate: new Date('2026-06-05'),
    merchantName: '○○임대',
    amount: 1100000,
    vatAmount: 100000,
    sourceType: TransactionSourceType.TAX_INVOICE,
    processingKind: TransactionProcessingKind.AP_OCCURRENCE,
    vendorId: 'vendor-1',
    accountTitle: '지급임차료',
    subAccountTitle: '사무실임차료',
    vatStatus: VatStatus.DEDUCTIBLE,
  };

  it('T18a-3: 차변 비용+부가세대급금 / 대변 미지급금', () => {
    const plan = buildJournalEntryPlan(apTx as never);
    expect(plan.lines).toHaveLength(3);
    expect(plan.lines[0]).toMatchObject({
      accountTitle: '지급임차료',
      side: JournalLineSide.DEBIT,
      amount: 1000000,
    });
    expect(plan.lines[1]).toMatchObject({
      accountTitle: '부가세대급금',
      side: JournalLineSide.DEBIT,
      amount: 100000,
    });
    expect(plan.lines[2]).toMatchObject({
      accountTitle: '미지급금',
      side: JournalLineSide.CREDIT,
      amount: 1100000,
    });
    expect(plan.lines.some((l) => l.accountTitle === '가수금')).toBe(false);
    expect(plan.lines.some((l) => l.accountTitle === '보통예금')).toBe(false);
  });

  it('T18a-8: EXEMPT — 비용+미지급금, 부가세대급금 없음', () => {
    const plan = buildJournalEntryPlan({
      ...apTx,
      amount: 500000,
      vatAmount: null,
      vatStatus: VatStatus.EXEMPT,
    } as never);
    expect(plan.lines).toHaveLength(2);
    expect(plan.lines.some((l) => l.accountTitle === '부가세대급금')).toBe(
      false,
    );
    expect(plan.lines[0]).toMatchObject({
      accountTitle: '지급임차료',
      amount: 500000,
    });
    expect(plan.lines[1]).toMatchObject({
      accountTitle: '미지급금',
      amount: 500000,
    });
  });
});
