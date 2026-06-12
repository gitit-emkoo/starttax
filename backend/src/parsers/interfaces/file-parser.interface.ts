import { TaxInvoiceDirection, TransactionSourceType, UploadType } from '@prisma/client';
import { ParserResult } from '../types/parser-output.row';

export interface FileParserContext {
  buffer: Buffer;
  mimeType: string;
  originalFileName: string;
  uploadType: UploadType;
  sourceType: TransactionSourceType;
  sourceFileId: string;
  taxInvoiceDirection?: TaxInvoiceDirection | null;
}

export interface FileParser {
  readonly parserId: string;
  readonly parserVersion: string;
  supports(ctx: FileParserContext): boolean;
  parse(ctx: FileParserContext): ParserResult;
}
