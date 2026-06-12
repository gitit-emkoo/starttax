import { TransactionSourceType, TransactionStatus } from '@prisma/client';
import {
  applyPayrollExpenseGate,
  buildExpenseOccurrenceSummary,
} from './expense-occurrence-axis.util';

describe('buildExpenseOccurrenceSummary', () => {
  it('unlocks bank when card and tax axes are fully confirmed', () => {
    const summary = buildExpenseOccurrenceSummary([
      {
        sourceType: TransactionSourceType.CARD_CSV,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
      {
        sourceType: TransactionSourceType.TAX_INVOICE,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
    ]);
    expect(summary.cardAxisReady).toBe(true);
    expect(summary.taxAxisReady).toBe(true);
    expect(summary.bankUploadUnlocked).toBe(true);
    expect(summary.bankAxisReady).toBe(false);
    expect(summary.monthExpenseFlowReady).toBe(false);
  });

  it('marks month flow ready when card, tax, and bank are present', () => {
    const summary = buildExpenseOccurrenceSummary([
      {
        sourceType: TransactionSourceType.CARD_CSV,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
      {
        sourceType: TransactionSourceType.TAX_INVOICE,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
      {
        sourceType: TransactionSourceType.BANK_CSV,
        status: TransactionStatus.RAW,
      },
    ]);
    expect(summary.bankAxisReady).toBe(true);
    expect(summary.monthExpenseFlowReady).toBe(true);
  });

  it('blocks bank when card still pending review', () => {
    const summary = buildExpenseOccurrenceSummary([
      {
        sourceType: TransactionSourceType.CARD_CSV,
        status: TransactionStatus.NEED_REVIEW,
      },
      {
        sourceType: TransactionSourceType.HOMETAX_EXCEL,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
    ]);
    expect(summary.cardAxisReady).toBe(false);
    expect(summary.taxAxisReady).toBe(true);
    expect(summary.bankUploadUnlocked).toBe(false);
  });

  it('blocks bank when payroll expense not confirmed (docs/29 할일 4)', () => {
    const base = buildExpenseOccurrenceSummary([
      {
        sourceType: TransactionSourceType.CARD_CSV,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
      {
        sourceType: TransactionSourceType.TAX_INVOICE,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
    ]);
    const blocked = applyPayrollExpenseGate(base, {
      hasFiling: true,
      filingStatus: 'FILED',
      expenseStatus: 'DRAFT',
    });
    expect(blocked.payrollExpense.expenseReady).toBe(false);
    expect(blocked.bankUploadUnlocked).toBe(false);

    const ready = applyPayrollExpenseGate(base, {
      hasFiling: true,
      filingStatus: 'FILED',
      expenseStatus: 'CONFIRMED',
    });
    expect(ready.payrollExpense.expenseReady).toBe(true);
    expect(ready.bankUploadUnlocked).toBe(true);
  });
});
