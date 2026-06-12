import { TransactionSourceType, VatStatus } from '@prisma/client';

/**
 * 증빙(sourceType) 기반 fallback VAT 후보.
 * proof_type 필드 도입 전까지 TransactionSourceType을 SSoT로 사용.
 */
export function suggestVatForProofSource(
  sourceType: TransactionSourceType,
): VatStatus {
  switch (sourceType) {
    case TransactionSourceType.SIMPLE_RECEIPT:
    case TransactionSourceType.PAPER_TAX_INVOICE:
      return VatStatus.NON_DEDUCTIBLE;
    case TransactionSourceType.CARD_CSV:
    case TransactionSourceType.BANK_CSV:
    case TransactionSourceType.CASH_RECEIPT:
    case TransactionSourceType.TAX_INVOICE:
    case TransactionSourceType.HOMETAX_EXCEL:
    case TransactionSourceType.MANUAL_INPUT:
      return VatStatus.DEDUCTIBLE;
    default:
      return VatStatus.DEDUCTIBLE;
  }
}
