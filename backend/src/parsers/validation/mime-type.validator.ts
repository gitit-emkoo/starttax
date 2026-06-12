import { UploadType } from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { isSummaryOnlyByMime } from '../upload-type.mapper';

const CSV_MIMES = ['text/csv', 'application/csv', 'text/plain'];
const EXCEL_MIMES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
];
const PDF_MIMES = ['application/pdf'];

export function assertSupportedMime(
  uploadType: UploadType,
  mimeType: string,
  fileName: string,
): void {
  const lower = mimeType.toLowerCase();
  const ext = fileName.toLowerCase();

  if (isSummaryOnlyByMime(uploadType, lower)) {
    if (PDF_MIMES.some((m) => lower.includes(m)) || ext.endsWith('.pdf')) {
      return;
    }
  }

  const tabularOk =
    CSV_MIMES.some((m) => lower.includes(m)) ||
    EXCEL_MIMES.some((m) => lower.includes(m)) ||
    ext.endsWith('.csv') ||
    ext.endsWith('.xlsx') ||
    ext.endsWith('.xls');

  if (tabularOk) {
    return;
  }

  throw new AppException(
    ErrorCodes.UNSUPPORTED_FILE_FORMAT,
    '지원하지 않는 파일 형식입니다.',
    HttpStatus.BAD_REQUEST,
    { uploadType, mimeType, fileName },
  );
}
