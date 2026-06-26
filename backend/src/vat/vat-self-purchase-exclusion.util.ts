import {
  TransactionProcessingKind,
  TransactionSourceType,
} from '@prisma/client';
import { normalizeBusinessNumber } from '../reconciliation/ap-occurrence/business-number.util';

const AP_TAX_INVOICE_SOURCES = new Set<TransactionSourceType>([
  TransactionSourceType.TAX_INVOICE,
  TransactionSourceType.HOMETAX_EXCEL,
  TransactionSourceType.PAPER_TAX_INVOICE,
]);

export type VatSelfPurchaseRow = {
  processingKind: TransactionProcessingKind;
  sourceType: TransactionSourceType;
  vendorBusinessNumber?: string | null;
};

export function isPurchaseTaxInvoiceRow(row: VatSelfPurchaseRow): boolean {
  if (
    row.processingKind === TransactionProcessingKind.AP_OCCURRENCE &&
    AP_TAX_INVOICE_SOURCES.has(row.sourceType)
  ) {
    return true;
  }

  return (
    row.processingKind === TransactionProcessingKind.EXPENSE_OCCURRENCE &&
    row.sourceType === TransactionSourceType.PAPER_TAX_INVOICE
  );
}

/** 공급자 사업자번호 = 법인 사업자번호인 매입 세금계산서 — 신고 집계 제외 */
export function isSelfPurchaseApRow(
  row: VatSelfPurchaseRow,
  corporationBusinessNumber: string | null | undefined,
): boolean {
  if (!isPurchaseTaxInvoiceRow(row)) {
    return false;
  }

  const corpBn = normalizeBusinessNumber(corporationBusinessNumber);
  const vendorBn = normalizeBusinessNumber(row.vendorBusinessNumber);
  if (!corpBn || !vendorBn) {
    return false;
  }

  return corpBn === vendorBn;
}

export function buildSelfPurchaseExclusionWarning(skippedCount: number): string {
  return `자기거래(본인 발행) 매입세금계산서 ${skippedCount}건은 집계에서 제외됩니다.`;
}
