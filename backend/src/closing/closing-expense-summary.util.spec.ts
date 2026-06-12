import { JournalLineSide } from '@prisma/client';
import { buildExpenseByAccountSummary } from './closing-expense-summary.util';

describe('buildExpenseByAccountSummary', () => {
  it('groups by main account and sub-account from expense debits only', () => {
    const result = buildExpenseByAccountSummary([
      {
        accountTitle: '복리후생비',
        subAccountTitle: '식대',
        side: JournalLineSide.DEBIT,
        amount: 70000,
      },
      {
        accountTitle: '복리후생비',
        subAccountTitle: '간식대',
        side: JournalLineSide.DEBIT,
        amount: 20000,
      },
      {
        accountTitle: '부가세대급금',
        subAccountTitle: null,
        side: JournalLineSide.DEBIT,
        amount: 9000,
      },
      {
        accountTitle: '카드미지급금',
        subAccountTitle: null,
        side: JournalLineSide.CREDIT,
        amount: 99000,
      },
    ]);

    expect(result.expenseTotal).toBe(90000);
    expect(result.vatInputTotal).toBe(9000);
    expect(result.accounts).toHaveLength(1);
    expect(result.accounts[0].displayName).toBe('복리후생');
    expect(result.accounts[0].amount).toBe(90000);
    expect(result.accounts[0].subAccounts).toHaveLength(2);
    expect(result.accounts[0].subAccounts[0].displayName).toBe('식대');
  });

  it('매출채권 차변은 비용 집계에서 제외', () => {
    const result = buildExpenseByAccountSummary([
      {
        accountTitle: '매출채권',
        subAccountTitle: '제렉스스포츠',
        side: JournalLineSide.DEBIT,
        amount: 11_322_300,
      },
      {
        accountTitle: '복리후생비',
        subAccountTitle: '식대',
        side: JournalLineSide.DEBIT,
        amount: 50_000,
      },
    ]);

    expect(result.expenseTotal).toBe(50_000);
    expect(result.accounts).toHaveLength(1);
    expect(result.accounts[0].accountTitle).toBe('복리후생비');
  });
});
