import { Injectable } from '@nestjs/common';
import { TaxInvoiceDirection, UploadType } from '@prisma/client';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { ErrorCodes } from '../common/errors/error-codes';
import {
  FileParser,
  FileParserContext,
} from './interfaces/file-parser.interface';
import { ParserResult } from './types/parser-output.row';
import { isSummaryOnlyByMime, toSourceType } from './upload-type.mapper';
import { CardCsvParser } from './impl/card-csv.parser';
import { BankCsvParser } from './impl/bank-csv.parser';
import { HometaxCardSalesParser } from './impl/hometax-card-sales.parser';
import { HometaxExcelParser } from './impl/hometax-excel.parser';
import { CashReceiptParser } from './impl/cash-receipt.parser';
import { TaxInvoiceTabularParser } from './impl/tax-invoice-tabular.parser';
import { FilingPdfSummaryParser } from './impl/filing-pdf-summary.parser';

@Injectable()
export class ParserRegistryService {
  private readonly parsers: FileParser[];

  constructor() {
    this.parsers = [
      new FilingPdfSummaryParser(),
      new CardCsvParser(),
      new BankCsvParser(),
      new HometaxExcelParser(),
      new HometaxCardSalesParser(),
      new CashReceiptParser(),
      new TaxInvoiceTabularParser(),
    ];
  }

  parse(
    uploadType: UploadType,
    buffer: Buffer,
    mimeType: string,
    originalFileName: string,
    sourceFileId: string,
    taxInvoiceDirection?: TaxInvoiceDirection | null,
  ): ParserResult {
    const sourceType = toSourceType(uploadType);
    const ctx: FileParserContext = {
      buffer,
      mimeType,
      originalFileName,
      uploadType,
      sourceType,
      sourceFileId,
      taxInvoiceDirection,
    };

    if (isSummaryOnlyByMime(uploadType, mimeType)) {
      const pdfParser = this.parsers.find((p) => p.parserId === 'filing-pdf-summary');
      if (pdfParser?.supports(ctx)) {
        return pdfParser.parse(ctx);
      }
    }

    const parser = this.parsers.find(
      (p) => p.parserId !== 'filing-pdf-summary' && p.supports(ctx),
    );

    if (!parser) {
      throw new AppException(
        ErrorCodes.UNSUPPORTED_FILE_FORMAT,
        '이 upload_type에 맞는 파서를 찾을 수 없습니다.',
        HttpStatus.BAD_REQUEST,
        { uploadType, mimeType },
      );
    }

    return parser.parse(ctx);
  }
}
