import {
  TransactionProcessingKind,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import { splitVatFromTotal } from '../accounting/vat/vat-split.util';
import type { VatAggregationSkipReason } from './vat-aggregation.types';
import { resolvePurchaseTaxInvoiceBucket } from './vat-fixed-asset-purchase.util';

export type VatTransactionRow = {
  id: string;
  sourceType: TransactionSourceType;
  processingKind: TransactionProcessingKind;
  vatStatus: VatStatus | null;
  accountTitle?: string | null;
};

const SETTLEMENT_PROCESSING_KINDS = new Set<TransactionProcessingKind>([
  TransactionProcessingKind.BANK_SETTLEMENT_CANDIDATE,
  TransactionProcessingKind.AP_PAYMENT_CANDIDATE,
  TransactionProcessingKind.PREPAID_CANDIDATE,
  TransactionProcessingKind.AR_COLLECTION_CANDIDATE,
  TransactionProcessingKind.ADVANCE_RECEIVED_CANDIDATE,
  TransactionProcessingKind.BANK_DUPLICATE_IGNORED,
]);

const TAX_INVOICE_PURCHASE_SOURCES = new Set<TransactionSourceType>([
  TransactionSourceType.TAX_INVOICE,
  TransactionSourceType.HOMETAX_EXCEL,
  TransactionSourceType.PAPER_TAX_INVOICE,
]);

const CARD_EXPENSE_SOURCES = new Set<TransactionSourceType>([
  TransactionSourceType.CARD_CSV,
  TransactionSourceType.CASH_RECEIPT,
]);

export function roundMoney(value: number): number {
  return Math.round(value);
}

export function decimalToMoney(value: unknown): number {
  if (value == null) return 0;
  if (typeof value === 'number') return roundMoney(value);
  if (typeof value === 'object' && value !== null && 'toNumber' in value) {
    return roundMoney((value as { toNumber: () => number }).toNumber());
  }
  return roundMoney(Number(value));
}

export function resolveRowAmounts(
  amount: number,
  vatAmount: number | null,
): { supply: number; vat: number } {
  const split = splitVatFromTotal(amount, vatAmount);
  return { supply: split.supplyAmount, vat: split.vatAmount };
}

export function classifyVatAggregationRow(
  row: VatTransactionRow,
  excludedIds?: ReadonlySet<string>,
):
  | { include: false; reason: VatAggregationSkipReason }
  | { include: true; bucket: '1' | '3' | '10' | '11' | '15' | '17' } {
  if (excludedIds?.has(row.id)) {
    return { include: false, reason: 'EXCLUDED_DUPLICATE' };
  }

  if (row.sourceType === TransactionSourceType.BANK_CSV) {
    return { include: false, reason: 'BANK_CSV' };
  }

  if (SETTLEMENT_PROCESSING_KINDS.has(row.processingKind)) {
    return { include: false, reason: 'SETTLEMENT_KIND' };
  }

  if (row.vatStatus == null) {
    return { include: false, reason: 'NULL_VAT_STATUS' };
  }

  if (row.vatStatus === VatStatus.OUT_OF_SCOPE) {
    return { include: false, reason: 'OUT_OF_SCOPE' };
  }

  if (
    row.processingKind === TransactionProcessingKind.AR_OCCURRENCE &&
    row.vatStatus === VatStatus.DEDUCTIBLE
  ) {
    return { include: true, bucket: '1' };
  }

  if (
    row.processingKind === TransactionProcessingKind.CARD_SALES_OCCURRENCE &&
    row.vatStatus === VatStatus.DEDUCTIBLE
  ) {
    return { include: true, bucket: '3' };
  }

  if (
    row.processingKind === TransactionProcessingKind.AP_OCCURRENCE &&
    row.sourceType === TransactionSourceType.CASH_RECEIPT
  ) {
    if (row.vatStatus === VatStatus.DEDUCTIBLE) {
      return { include: true, bucket: '15' };
    }
    if (row.vatStatus === VatStatus.NON_DEDUCTIBLE) {
      return { include: true, bucket: '17' };
    }
    return { include: false, reason: 'EXEMPT_OR_ZERO_RATED' };
  }

  if (
    row.processingKind === TransactionProcessingKind.AP_OCCURRENCE &&
    TAX_INVOICE_PURCHASE_SOURCES.has(row.sourceType)
  ) {
    if (row.vatStatus === VatStatus.DEDUCTIBLE) {
      return {
        include: true,
        bucket: resolvePurchaseTaxInvoiceBucket(row.accountTitle),
      };
    }
    if (row.vatStatus === VatStatus.NON_DEDUCTIBLE) {
      return { include: true, bucket: '17' };
    }
    return { include: false, reason: 'EXEMPT_OR_ZERO_RATED' };
  }

  if (
    row.sourceType === TransactionSourceType.PAPER_TAX_INVOICE &&
    row.processingKind === TransactionProcessingKind.EXPENSE_OCCURRENCE
  ) {
    if (row.vatStatus === VatStatus.DEDUCTIBLE) {
      return {
        include: true,
        bucket: resolvePurchaseTaxInvoiceBucket(row.accountTitle),
      };
    }
    if (row.vatStatus === VatStatus.NON_DEDUCTIBLE) {
      return { include: true, bucket: '17' };
    }
    return { include: false, reason: 'EXEMPT_OR_ZERO_RATED' };
  }

  if (
    row.processingKind === TransactionProcessingKind.EXPENSE_OCCURRENCE &&
    CARD_EXPENSE_SOURCES.has(row.sourceType)
  ) {
    if (row.vatStatus === VatStatus.DEDUCTIBLE) {
      return { include: true, bucket: '15' };
    }
    if (row.vatStatus === VatStatus.NON_DEDUCTIBLE) {
      return { include: true, bucket: '17' };
    }
    return { include: false, reason: 'EXEMPT_OR_ZERO_RATED' };
  }

  if (row.sourceType === TransactionSourceType.SIMPLE_RECEIPT) {
    if (row.vatStatus === VatStatus.NON_DEDUCTIBLE) {
      return { include: true, bucket: '17' };
    }
    return { include: false, reason: 'NOT_IN_SCOPE' };
  }

  return { include: false, reason: 'NOT_IN_SCOPE' };
}
