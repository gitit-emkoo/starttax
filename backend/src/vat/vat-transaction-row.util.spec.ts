import {
  TransactionProcessingKind,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import { classifyVatAggregationRow } from './vat-transaction-row.util';

describe('classifyVatAggregationRow (docs/30 §4-6)', () => {
  it('PAPER_TAX_INVOICE 매입 AP → (10)', () => {
    expect(
      classifyVatAggregationRow({
        id: 'paper-ap',
        sourceType: TransactionSourceType.PAPER_TAX_INVOICE,
        processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        vatStatus: VatStatus.DEDUCTIBLE,
      }),
    ).toEqual({ include: true, bucket: '10' });
  });

  it('CASH_RECEIPT AP 매입 → (15)', () => {
    expect(
      classifyVatAggregationRow({
        id: 'cash-ap',
        sourceType: TransactionSourceType.CASH_RECEIPT,
        processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        vatStatus: VatStatus.DEDUCTIBLE,
      }),
    ).toEqual({ include: true, bucket: '15' });
  });

  it('PAPER_TAX_INVOICE 매출 AR → (1)', () => {
    expect(
      classifyVatAggregationRow({
        id: 'paper-ar',
        sourceType: TransactionSourceType.PAPER_TAX_INVOICE,
        processingKind: TransactionProcessingKind.AR_OCCURRENCE,
        vatStatus: VatStatus.DEDUCTIBLE,
      }),
    ).toEqual({ include: true, bucket: '1' });
  });

  it('PAPER_TAX_INVOICE 매입 NON_DEDUCTIBLE → (17)', () => {
    expect(
      classifyVatAggregationRow({
        id: 'paper-nd',
        sourceType: TransactionSourceType.PAPER_TAX_INVOICE,
        processingKind: TransactionProcessingKind.AP_OCCURRENCE,
        vatStatus: VatStatus.NON_DEDUCTIBLE,
      }),
    ).toEqual({ include: true, bucket: '17' });
  });

  it('EXCLUDED_DUPLICATE → skip', () => {
    expect(
      classifyVatAggregationRow(
        {
          id: 'card-dup',
          sourceType: TransactionSourceType.CARD_CSV,
          processingKind: TransactionProcessingKind.EXPENSE_OCCURRENCE,
          vatStatus: VatStatus.DEDUCTIBLE,
        },
        new Set(['card-dup']),
      ),
    ).toEqual({ include: false, reason: 'EXCLUDED_DUPLICATE' });
  });
});
