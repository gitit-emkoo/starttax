import {
  JournalLineSide,
  TransactionProcessingKind,
  TransactionSourceType,
  TransactionStatus,
} from '@prisma/client';
import { isLikelyMisclassifiedBankCardExpense } from '../../closing/reconciliation.evaluator';

const EXPENSE_SYSTEM_ACCOUNTS = new Set([
  '부가세대급금',
  '카드미지급금',
  '보통예금',
  '가수금',
]);

export const MISCLASSIFIED_REPAIR_GUIDE =
  '통장 카드대금이 비용으로 처리된 건입니다. 수리하면 카드값 납부 확인 흐름으로 되돌립니다.';

export interface MisclassifiedBankExpenseCandidate {
  transactionId: string;
  transactionDate: Date;
  merchantName: string;
  amount: number;
  expenseAccountTitle: string | null;
  repairGuide: string;
}

export function hasMisclassifiedExpenseDebitLine(
  lines: Array<{ side: JournalLineSide; accountTitle: string }>,
): boolean {
  return lines.some(
    (l) =>
      l.side === JournalLineSide.DEBIT &&
      !EXPENSE_SYSTEM_ACCOUNTS.has(l.accountTitle),
  );
}

export function isMisclassifiedBankCardExpenseRow(params: {
  sourceType: TransactionSourceType;
  status: TransactionStatus;
  processingKind: TransactionProcessingKind;
  merchantName: string;
  amount: number;
  journalLines: Array<{ side: JournalLineSide; accountTitle: string }>;
}): boolean {
  if (params.sourceType !== TransactionSourceType.BANK_CSV) return false;
  if (params.status !== TransactionStatus.ACCOUNTING_CONFIRMED) return false;
  if (params.processingKind !== TransactionProcessingKind.EXPENSE_OCCURRENCE) {
    return false;
  }

  const hasExpenseDebit = hasMisclassifiedExpenseDebitLine(params.journalLines);
  return isLikelyMisclassifiedBankCardExpense({
    sourceType: params.sourceType,
    merchantName: params.merchantName,
    amount: params.amount,
    hasExpenseDebitLine: hasExpenseDebit,
  });
}

export function toMisclassifiedBankExpenseCandidate(params: {
  transactionId: string;
  transactionDate: Date;
  merchantName: string;
  amount: number;
  journalLines: Array<{ side: JournalLineSide; accountTitle: string }>;
}): MisclassifiedBankExpenseCandidate {
  const expenseLine = params.journalLines.find(
    (l) =>
      l.side === JournalLineSide.DEBIT &&
      !EXPENSE_SYSTEM_ACCOUNTS.has(l.accountTitle),
  );

  return {
    transactionId: params.transactionId,
    transactionDate: params.transactionDate,
    merchantName: params.merchantName,
    amount: params.amount,
    expenseAccountTitle: expenseLine?.accountTitle ?? null,
    repairGuide: MISCLASSIFIED_REPAIR_GUIDE,
  };
}
