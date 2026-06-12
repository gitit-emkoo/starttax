import { TransactionSourceType, UploadType } from '@prisma/client';
import {
  FileParser,
  FileParserContext,
} from '../interfaces/file-parser.interface';
import { ParserResult } from '../types/parser-output.row';
import { isSummaryOnlyByMime } from '../upload-type.mapper';

/** 신고/영수증 PDF — validation summary만 (TransactionRaw 미생성) */
export class FilingPdfSummaryParser implements FileParser {
  readonly parserId = 'filing-pdf-summary';
  readonly parserVersion = '1.0.0';

  supports(ctx: FileParserContext): boolean {
    return isSummaryOnlyByMime(ctx.uploadType, ctx.mimeType);
  }

  parse(ctx: FileParserContext): ParserResult {
    const fileSize = ctx.buffer.length;
    return {
      parserId: this.parserId,
      parserVersion: this.parserVersion,
      rows: [],
      failedRows: [],
      periodKey: null,
      totalAmount: 0,
      rowCount: 0,
      summaryPayload: {
        kind: 'filing_pdf_validation',
        uploadType: ctx.uploadType,
        sourceType: ctx.sourceType,
        originalFileName: ctx.originalFileName,
        fileSizeBytes: fileSize,
        note: 'PDF는 검증용 summary만 저장합니다. 계산 원천이 아닙니다.',
        extractedAt: new Date().toISOString(),
      },
    };
  }
}

export function summaryUploadTypes(): UploadType[] {
  return [
    UploadType.PAPER_TAX_INVOICE,
    UploadType.SIMPLE_RECEIPT,
    UploadType.TAX_INVOICE,
  ];
}
