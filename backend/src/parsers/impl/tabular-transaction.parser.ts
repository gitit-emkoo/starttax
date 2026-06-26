import { HttpStatus } from '@nestjs/common';
import { TaxInvoiceDirection, TransactionSourceType } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import {
  FileParser,
  FileParserContext,
} from '../interfaces/file-parser.interface';
import {
  ParserFailedRow,
  ParserOutputRow,
  ParserResult,
} from '../types/parser-output.row';
import {
  HOMETAX_SALES_BUSINESS_NUMBER_COLUMNS,
  findSalesTradeNameColumnIndex,
  resolveTradeNameForApRow,
  resolveTradeNameForArRow,
} from '../../reconciliation/ap-occurrence/hometax-trade-name.util';
import {
  derivePeriodKey,
  findColumnIndex,
  findHeaderRowIndex,
  parseAmountValue,
  parseDateValue,
} from '../utils/parse-field.utils';

const AP_SOURCE_TYPES = new Set<TransactionSourceType>([
  TransactionSourceType.HOMETAX_EXCEL,
  TransactionSourceType.TAX_INVOICE,
  TransactionSourceType.CASH_RECEIPT,
]);

export interface TabularColumnMap {
  date: string[];
  merchant: string[];
  amount: string[];
  vat?: string[];
  businessNumber?: string[];
}

export abstract class TabularTransactionParser implements FileParser {
  abstract readonly parserId: string;
  abstract readonly parserVersion: string;
  abstract readonly sourceType: TransactionSourceType;
  abstract readonly requiredColumnGroups: string[][];
  abstract readonly columnMap: TabularColumnMap;

  supports(ctx: FileParserContext): boolean {
    return ctx.sourceType === this.sourceType;
  }

  parse(ctx: FileParserContext): ParserResult {
    const table = this.readTable(ctx.buffer, ctx.mimeType, ctx.originalFileName);
    if (table.length < 2) {
      return this.emptyResult();
    }

    const headerRowIndex = findHeaderRowIndex(
      table,
      this.requiredColumnGroups,
    );
    if (headerRowIndex < 0) {
      throw new AppException(
        ErrorCodes.FILE_PARSE_FAILED,
        '파일을 읽을 수 없습니다. 앱에서 안내한 방식으로 다시 다운로드해 업로드해주세요.',
        HttpStatus.BAD_REQUEST,
        { missingColumnGroups: this.requiredColumnGroups },
      );
    }

    const headers = table[headerRowIndex].map((c) => String(c));

    const isSalesTaxInvoice =
      ctx.taxInvoiceDirection === TaxInvoiceDirection.SALES &&
      AP_SOURCE_TYPES.has(this.sourceType);

    const dateIdx = findColumnIndex(headers, this.columnMap.date);
    let merchantIdx = findColumnIndex(headers, this.columnMap.merchant);
    if (isSalesTaxInvoice) {
      const salesMerchantIdx = findSalesTradeNameColumnIndex(headers);
      if (salesMerchantIdx >= 0) {
        merchantIdx = salesMerchantIdx;
      }
    }
    const amountIdx = findColumnIndex(headers, this.columnMap.amount);
    const vatIdx = this.columnMap.vat
      ? findColumnIndex(headers, this.columnMap.vat)
      : -1;
    let businessNumberIdx = this.columnMap.businessNumber
      ? findColumnIndex(headers, this.columnMap.businessNumber)
      : -1;
    if (isSalesTaxInvoice) {
      const salesBnIdx = findColumnIndex(
        headers,
        HOMETAX_SALES_BUSINESS_NUMBER_COLUMNS,
      );
      if (salesBnIdx >= 0) businessNumberIdx = salesBnIdx;
    }

    if (dateIdx < 0 || merchantIdx < 0 || amountIdx < 0) {
      throw new AppException(
        ErrorCodes.FILE_PARSE_FAILED,
        '파일을 읽을 수 없습니다. 앱에서 안내한 방식으로 다시 다운로드해 업로드해주세요.',
        HttpStatus.BAD_REQUEST,
        { reason: 'column_mapping_failed' },
      );
    }

    const rows: ParserOutputRow[] = [];
    const failedRows: ParserFailedRow[] = [];
    const dates: Date[] = [];
    let totalAmount = 0;

    for (let i = headerRowIndex + 1; i < table.length; i++) {
      const line = table[i];
      const rawRow = Object.fromEntries(
        headers.map((h, idx) => [h, line[idx] ?? '']),
      );

      const date = parseDateValue(line[dateIdx]);
      const merchantCell = String(line[merchantIdx] ?? '').trim();
      const amount = parseAmountValue(line[amountIdx]);
      const vat =
        vatIdx >= 0 ? parseAmountValue(line[vatIdx]) ?? undefined : undefined;
      const rawBusinessNumber =
        businessNumberIdx >= 0
          ? String(line[businessNumberIdx] ?? '').trim()
          : undefined;

      let merchant = merchantCell;
      let businessNumber = rawBusinessNumber || undefined;

      if (AP_SOURCE_TYPES.has(this.sourceType)) {
        const resolved = isSalesTaxInvoice
          ? resolveTradeNameForArRow({
              merchantCell,
              businessNumberCell: rawBusinessNumber,
              rawPayload: rawRow,
            })
          : resolveTradeNameForApRow({
              merchantCell,
              businessNumberCell: rawBusinessNumber,
              rawPayload: rawRow,
            });
        merchant = resolved.tradeName;
        businessNumber = resolved.businessNumber ?? undefined;
      }

      if (!date || !merchant || amount == null) {
        failedRows.push({
          rowNumber: i + 1,
          rawPayload: rawRow,
          errorCode: 'FILE_PARSE_ROW_FAILED',
          errorMessage: '날짜·거래처·금액 중 일부를 읽을 수 없습니다.',
        });
        continue;
      }

      dates.push(date);
      totalAmount += amount;
      rows.push({
        transactionDate: this.formatDateKey(date),
        merchantName: merchant,
        amount,
        vatAmount: vat,
        businessNumber,
        sourceType: this.sourceType,
        sourceFileId: ctx.sourceFileId,
        rawPayload: {
          ...rawRow,
          ...(businessNumber ? { businessNumber } : {}),
          tradeName: merchant,
        },
      });
    }

    return {
      parserId: this.parserId,
      parserVersion: this.parserVersion,
      rows,
      failedRows,
      periodKey: derivePeriodKey(dates),
      totalAmount,
      rowCount: rows.length,
    };
  }

  protected abstract readTable(
    buffer: Buffer,
    mimeType: string,
    fileName: string,
  ): string[][];

  private formatDateKey(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  private emptyResult(): ParserResult {
    return {
      parserId: this.parserId,
      parserVersion: this.parserVersion,
      rows: [],
      failedRows: [],
      periodKey: null,
      totalAmount: 0,
      rowCount: 0,
    };
  }
}
