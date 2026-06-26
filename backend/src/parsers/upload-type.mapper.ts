import { TransactionSourceType, UploadType } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import { HttpStatus } from '@nestjs/common';

const UPLOAD_TO_SOURCE: Record<UploadType, TransactionSourceType> = {
  [UploadType.CARD_CSV]: TransactionSourceType.CARD_CSV,
  [UploadType.BANK_CSV]: TransactionSourceType.BANK_CSV,
  [UploadType.HOMETAX_EXCEL]: TransactionSourceType.HOMETAX_EXCEL,
  [UploadType.HOMETAX_CARD_SALES]: TransactionSourceType.HOMETAX_CARD_SALES,
  [UploadType.TAX_INVOICE]: TransactionSourceType.TAX_INVOICE,
  [UploadType.CASH_RECEIPT]: TransactionSourceType.CASH_RECEIPT,
  [UploadType.PAPER_TAX_INVOICE]: TransactionSourceType.PAPER_TAX_INVOICE,
  [UploadType.SIMPLE_RECEIPT]: TransactionSourceType.SIMPLE_RECEIPT,
};

/** PDF 등 — TransactionRaw 행 생성 없이 validation summary만 */
export function isSummaryOnlyByMime(
  uploadType: UploadType,
  mimeType: string,
): boolean {
  const isPdf = mimeType.includes('pdf');
  if (!isPdf) return false;
  return (
    uploadType === UploadType.PAPER_TAX_INVOICE ||
    uploadType === UploadType.SIMPLE_RECEIPT ||
    uploadType === UploadType.TAX_INVOICE
  );
}

export function toSourceType(uploadType: UploadType): TransactionSourceType {
  const source = UPLOAD_TO_SOURCE[uploadType];
  if (!source) {
    throw new AppException(
      ErrorCodes.VALIDATION_ERROR,
      '지원하지 않는 upload_type입니다.',
      HttpStatus.BAD_REQUEST,
      { uploadType },
    );
  }
  return source;
}
