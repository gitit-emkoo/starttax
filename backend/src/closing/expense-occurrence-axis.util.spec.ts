import { TransactionSourceType, TransactionStatus } from '@prisma/client';
import {
  applyPayrollExpenseGate,
  buildExpenseOccurrenceSummary,
} from './expense-occurrence-axis.util';

describe('buildExpenseOccurrenceSummary', () => {
  it('unlocks bank when card and both tax legs are fully confirmed', () => {
    const summary = buildExpenseOccurrenceSummary([
      {
        sourceType: TransactionSourceType.CARD_CSV,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
      {
        sourceType: TransactionSourceType.TAX_INVOICE,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        taxInvoiceDirection: 'PURCHASE',
      },
      {
        sourceType: TransactionSourceType.HOMETAX_EXCEL,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        taxInvoiceDirection: 'SALES',
      },
    ]);
    expect(summary.cardAxisReady).toBe(true);
    expect(summary.taxAxisReady).toBe(true);
    expect(summary.taxInvoicePurchase.confirmed).toBe(1);
    expect(summary.taxInvoiceSales.confirmed).toBe(1);
    expect(summary.bankUploadUnlocked).toBe(true);
    expect(summary.bankAxisReady).toBe(false);
    expect(summary.monthExpenseFlowReady).toBe(false);
  });

  it('blocks tax axis when only purchase is confirmed', () => {
    const summary = buildExpenseOccurrenceSummary([
      {
        sourceType: TransactionSourceType.CARD_CSV,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
      {
        sourceType: TransactionSourceType.TAX_INVOICE,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        taxInvoiceDirection: 'PURCHASE',
      },
    ]);
    expect(summary.taxInvoicePurchase.confirmed).toBe(1);
    expect(summary.taxInvoiceSales.confirmed).toBe(0);
    expect(summary.taxAxisReady).toBe(false);
    expect(summary.bankUploadUnlocked).toBe(false);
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
        taxInvoiceDirection: 'PURCHASE',
      },
      {
        sourceType: TransactionSourceType.HOMETAX_EXCEL,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        taxInvoiceDirection: 'SALES',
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
        taxInvoiceDirection: 'PURCHASE',
      },
      {
        sourceType: TransactionSourceType.HOMETAX_EXCEL,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        taxInvoiceDirection: 'SALES',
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
        taxInvoiceDirection: 'PURCHASE',
      },
      {
        sourceType: TransactionSourceType.HOMETAX_EXCEL,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        taxInvoiceDirection: 'SALES',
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

  it('marks card sales axis ready when waived without upload', () => {
    const summary = buildExpenseOccurrenceSummary([], {
      cardSalesWaived: true,
    });
    expect(summary.cardSales.waived).toBe(true);
    expect(summary.cardSalesAxisReady).toBe(true);
    expect(summary.cardSales.uploaded).toBe(false);
  });

  it('unlocks tax axis when both tax invoice legs are waived', () => {
    const summary = buildExpenseOccurrenceSummary(
      [
        {
          sourceType: TransactionSourceType.CARD_CSV,
          status: TransactionStatus.ACCOUNTING_CONFIRMED,
        },
      ],
      { taxInvoicePurchaseWaived: true, taxInvoiceSalesWaived: true },
    );
    expect(summary.taxAxisReady).toBe(true);
    expect(summary.taxInvoicePurchase.waived).toBe(true);
    expect(summary.taxInvoiceSales.waived).toBe(true);
    expect(summary.bankUploadUnlocked).toBe(true);
  });

  it('unlocks tax axis when purchase uploaded and sales waived', () => {
    const summary = buildExpenseOccurrenceSummary(
      [
        {
          sourceType: TransactionSourceType.CARD_CSV,
          status: TransactionStatus.ACCOUNTING_CONFIRMED,
        },
        {
          sourceType: TransactionSourceType.TAX_INVOICE,
          status: TransactionStatus.ACCOUNTING_CONFIRMED,
          taxInvoiceDirection: 'PURCHASE',
        },
      ],
      { taxInvoiceSalesWaived: true },
    );
    expect(summary.taxAxisReady).toBe(true);
  });

  it('tracks cash receipt purchase axis separately from card', () => {
    const summary = buildExpenseOccurrenceSummary(
      [
        {
          sourceType: TransactionSourceType.CASH_RECEIPT,
          status: TransactionStatus.ACCOUNTING_CONFIRMED,
        },
      ],
      { cashReceiptPurchaseWaived: false },
    );
    expect(summary.cashReceiptPurchaseAxisReady).toBe(true);
    expect(summary.cashReceiptPurchase.confirmed).toBe(1);
    expect(summary.cardAxisReady).toBe(false);
  });

  it('marks cash receipt purchase axis ready when waived', () => {
    const summary = buildExpenseOccurrenceSummary([], {
      cashReceiptPurchaseWaived: true,
    });
    expect(summary.cashReceiptPurchase.waived).toBe(true);
    expect(summary.cashReceiptPurchaseAxisReady).toBe(true);
  });

  it('marks card sales axis ready when hometax upload confirmed', () => {
    const summary = buildExpenseOccurrenceSummary([
      {
        sourceType: TransactionSourceType.HOMETAX_CARD_SALES,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
      },
    ]);
    expect(summary.cardSalesAxisReady).toBe(true);
    expect(summary.cardSales.confirmed).toBe(1);
  });

  it('treats missing direction as purchase', () => {
    const summary = buildExpenseOccurrenceSummary([
      {
        sourceType: TransactionSourceType.HOMETAX_EXCEL,
        status: TransactionStatus.ACCOUNTING_CONFIRMED,
        taxInvoiceDirection: null,
      },
    ]);
    expect(summary.taxInvoicePurchase.confirmed).toBe(1);
    expect(summary.taxInvoiceSales.confirmed).toBe(0);
  });
});
