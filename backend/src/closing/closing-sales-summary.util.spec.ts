import { JournalLineSide } from '@prisma/client';
import { buildSalesByAccountSummary } from './closing-sales-summary.util';

describe('buildSalesByAccountSummary', () => {
  it('매출채권·매출·부가세예수금을 분리 집계', () => {
    const result = buildSalesByAccountSummary([
      {
        accountTitle: '매출채권',
        subAccountTitle: '제렉스스포츠주식회사',
        side: JournalLineSide.DEBIT,
        amount: 11_322_300,
      },
      {
        accountTitle: '서비스매출',
        subAccountTitle: '플랫폼매출',
        side: JournalLineSide.CREDIT,
        amount: 10_293_000,
      },
      {
        accountTitle: '부가세예수금',
        subAccountTitle: null,
        side: JournalLineSide.CREDIT,
        amount: 1_029_300,
      },
    ]);

    expect(result.salesTotal).toBe(10_293_000);
    expect(result.vatOutputTotal).toBe(1_029_300);
    expect(result.accounts).toHaveLength(1);
    expect(result.accounts[0].accountTitle).toBe('서비스매출');
    expect(result.accounts[0].amount).toBe(10_293_000);
    expect(result.accounts[0].subAccounts[0].displayName).toBe('플랫폼매출');
  });
});
