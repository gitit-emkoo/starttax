import { JournalLineSide } from '@prisma/client';
import { shortenAccountTitleForDisplay } from '../accounting/chart-of-accounts/settlement-display.util';

/** 사용자 「어디에 얼마 썼는지」에 노출하지 않는 계정 */
export const LEDGER_SYSTEM_ACCOUNTS = new Set([
  '부가세대급금',
  '카드미지급금',
  '보통예금',
  '가수금',
  '부가세예수금',
]);

export const VAT_INPUT_ACCOUNT = '부가세대급금';

/** 비용(매입) 집계에서 제외 — 자산·부채·매출 관련 */
export const NON_EXPENSE_LEDGER_ACCOUNTS = new Set([
  ...LEDGER_SYSTEM_ACCOUNTS,
  '매출채권',
  '부가세예수금',
  '미지급금',
  '선급금',
  '선수금',
]);

export interface ExpenseJournalLineInput {
  accountTitle: string;
  subAccountTitle: string | null;
  side: JournalLineSide;
  amount: number;
}

export interface ExpenseSubAccountRow {
  subAccountTitle: string | null;
  displayName: string;
  amount: number;
  lineCount: number;
}

export interface ExpenseAccountRow {
  accountTitle: string;
  displayName: string;
  amount: number;
  lineCount: number;
  subAccounts: ExpenseSubAccountRow[];
}

export interface ExpenseByAccountSummary {
  expenseTotal: number;
  vatInputTotal: number;
  accounts: ExpenseAccountRow[];
}

function subDisplayName(subAccountTitle: string | null): string {
  return subAccountTitle?.trim() || '기타';
}

export function buildExpenseByAccountSummary(
  lines: ExpenseJournalLineInput[],
): ExpenseByAccountSummary {
  let vatInputTotal = 0;

  const accountMap = new Map<
    string,
    {
      accountTitle: string;
      amount: number;
      lineCount: number;
      subs: Map<string, { subAccountTitle: string | null; amount: number; lineCount: number }>;
    }
  >();

  for (const line of lines) {
    if (line.accountTitle === VAT_INPUT_ACCOUNT && line.side === JournalLineSide.DEBIT) {
      vatInputTotal += line.amount;
      continue;
    }

    if (NON_EXPENSE_LEDGER_ACCOUNTS.has(line.accountTitle)) {
      continue;
    }

    if (line.side !== JournalLineSide.DEBIT) {
      continue;
    }

    const accountTitle = line.accountTitle;
    const accountRow = accountMap.get(accountTitle) ?? {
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
    accountMap.set(accountTitle, accountRow);
  }

  const accounts: ExpenseAccountRow[] = [...accountMap.values()]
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

  const expenseTotal = accounts.reduce((s, a) => s + a.amount, 0);

  return {
    expenseTotal,
    vatInputTotal,
    accounts,
  };
}

export function findExpenseAccount(
  summary: ExpenseByAccountSummary,
  accountTitle: string,
): ExpenseAccountRow | null {
  return summary.accounts.find((a) => a.accountTitle === accountTitle) ?? null;
}
