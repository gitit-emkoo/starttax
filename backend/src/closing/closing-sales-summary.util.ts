import { JournalLineSide } from '@prisma/client';
import { shortenAccountTitleForDisplay } from '../accounting/chart-of-accounts/settlement-display.util';
export const VAT_OUTPUT_ACCOUNT = '부가세예수금';
export const AR_RECEIVABLE_ACCOUNT = '매출채권';

export interface SalesJournalLineInput {
  accountTitle: string;
  subAccountTitle: string | null;
  side: JournalLineSide;
  amount: number;
}

export interface SalesAccountRow {
  accountTitle: string;
  displayName: string;
  amount: number;
  lineCount: number;
  subAccounts: {
    subAccountTitle: string | null;
    displayName: string;
    amount: number;
    lineCount: number;
  }[];
}

export interface SalesByAccountSummary {
  salesTotal: number;
  vatOutputTotal: number;
  accounts: SalesAccountRow[];
}

function subDisplayName(subAccountTitle: string | null): string {
  return subAccountTitle?.trim() || '기타';
}

function isRevenueAccountTitle(accountTitle: string): boolean {
  return accountTitle.includes('매출') && accountTitle !== AR_RECEIVABLE_ACCOUNT;
}

type AccountAgg = {
  accountTitle: string;
  amount: number;
  lineCount: number;
  subs: Map<
    string,
    {
      subAccountTitle: string | null;
      amount: number;
      lineCount: number;
    }
  >;
};

function upsertLine(map: Map<string, AccountAgg>, line: SalesJournalLineInput): void {
  const accountTitle = line.accountTitle;
  const accountRow = map.get(accountTitle) ?? {
    accountTitle,
    amount: 0,
    lineCount: 0,
    subs: new Map(),
  };
  accountRow.amount += line.amount;
  accountRow.lineCount += 1;

  const subKey = line.subAccountTitle?.trim() ?? '';
  const subRow = accountRow.subs.get(subKey) ?? {
    subAccountTitle: line.subAccountTitle,
    amount: 0,
    lineCount: 0,
  };
  subRow.amount += line.amount;
  subRow.lineCount += 1;
  accountRow.subs.set(subKey, subRow);
  map.set(accountTitle, accountRow);
}

export function buildSalesByAccountSummary(
  lines: SalesJournalLineInput[],
): SalesByAccountSummary {
  let vatOutputTotal = 0;
  const revenueMap = new Map<string, AccountAgg>();

  for (const line of lines) {
    if (line.accountTitle === VAT_OUTPUT_ACCOUNT && line.side === JournalLineSide.CREDIT) {
      vatOutputTotal += line.amount;
      continue;
    }

    // 매출채권(차변·합계금액)은 수금/상계 축 — 계정별 목록에는 매출 계정(공급가액)만 노출
    if (isRevenueAccountTitle(line.accountTitle) && line.side === JournalLineSide.CREDIT) {
      upsertLine(revenueMap, line);
    }
  }

  const toRows = (map: Map<string, AccountAgg>): SalesAccountRow[] =>
    [...map.values()]
      .map((a) => ({
        accountTitle: a.accountTitle,
        displayName: shortenAccountTitleForDisplay(a.accountTitle),
        amount: a.amount,
        lineCount: a.lineCount,
        subAccounts: [...a.subs.values()]
          .map((s) => ({
            subAccountTitle: s.subAccountTitle,
            displayName: subDisplayName(s.subAccountTitle),
            amount: s.amount,
            lineCount: s.lineCount,
          }))
          .sort((x, y) => y.amount - x.amount),
      }))
      .sort((a, b) => b.amount - a.amount);

  const accounts = toRows(revenueMap);

  const salesTotal = [...revenueMap.values()].reduce((s, a) => s + a.amount, 0);

  return {
    salesTotal,
    vatOutputTotal,
    accounts,
  };
}

export function findSalesAccount(
  summary: SalesByAccountSummary,
  accountTitle: string,
): SalesAccountRow | null {
  return summary.accounts.find((a) => a.accountTitle === accountTitle) ?? null;
}
