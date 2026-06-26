import { TransactionSourceType } from '@prisma/client';
import { parseCsvTable } from '../utils/csv-table.utils';
import { parseExcelTable } from '../utils/excel-table.utils';
import {
  derivePeriodKey,
  findColumnIndex,
  findHeaderRowIndex,
  parseAmountValue,
  parseDateValue,
} from '../utils/parse-field.utils';
import {
  FileParser,
  FileParserContext,
} from '../interfaces/file-parser.interface';
import {
  ParserFailedRow,
  ParserOutputRow,
  ParserResult,
} from '../types/parser-output.row';

const DEFAULT_MERCHANT = '카드·현금영수증 매출';

/**
 * 홈택스 → 조회/발급 → 신용카드·현금영수증 매출 엑셀 (docs/32 §2)
 */
export class HometaxCardSalesParser implements FileParser {
  readonly parserId = 'hometax-card-sales';
  readonly parserVersion = '1.0.0';
  readonly sourceType = TransactionSourceType.HOMETAX_CARD_SALES;

  private readonly requiredColumnGroups = [
    ['거래일자', '승인일', '매출일', '일자', 'date'],
    ['공급가액', '합계금액', '금액', 'amount'],
  ];

  supports(ctx: FileParserContext): boolean {
    return ctx.sourceType === this.sourceType;
  }

  parse(ctx: FileParserContext): ParserResult {
    const table = this.readTable(ctx.buffer, ctx.mimeType, ctx.originalFileName);
    if (table.length < 2) {
      return this.emptyResult();
    }

    const headerRowIndex = findHeaderRowIndex(table, this.requiredColumnGroups);
    if (headerRowIndex < 0) {
      throw new Error('HOMETAX_CARD_SALES_HEADER_NOT_FOUND');
    }

    const headers = table[headerRowIndex].map((c) => String(c));
    const dateIdx = findColumnIndex(headers, [
      '거래일자',
      '승인일',
      '매출일',
      '일자',
      'date',
      '작성일자',
    ]);
    const supplyIdx = findColumnIndex(headers, [
      '공급가액',
      '공급가',
      'supply',
    ]);
    const totalIdx = findColumnIndex(headers, [
      '합계금액',
      '합계',
      '금액',
      'amount',
    ]);
    const vatIdx = findColumnIndex(headers, ['세액', '부가세', '부가세액', 'vat']);
    const merchantIdx = findColumnIndex(headers, [
      '카드사',
      '카드사명',
      '가맹점명',
      'merchant',
    ]);

    if (dateIdx < 0 || (supplyIdx < 0 && totalIdx < 0)) {
      throw new Error('HOMETAX_CARD_SALES_COLUMN_MAP_FAILED');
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
      const supply =
        supplyIdx >= 0 ? parseAmountValue(line[supplyIdx]) : null;
      const total =
        totalIdx >= 0 ? parseAmountValue(line[totalIdx]) : null;
      const vat =
        vatIdx >= 0 ? parseAmountValue(line[vatIdx]) ?? undefined : undefined;

      let amount: number | null = null;
      if (total != null) {
        amount = total;
      } else if (supply != null) {
        amount = supply + (vat ?? 0);
      }

      const merchantCell =
        merchantIdx >= 0 ? String(line[merchantIdx] ?? '').trim() : '';
      const merchant = merchantCell || DEFAULT_MERCHANT;

      if (!date || amount == null || amount <= 0) {
        failedRows.push({
          rowNumber: i + 1,
          rawPayload: rawRow,
          errorCode: 'FILE_PARSE_ROW_FAILED',
          errorMessage: '날짜·금액을 읽을 수 없습니다.',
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
        sourceType: this.sourceType,
        sourceFileId: ctx.sourceFileId,
        rawPayload: rawRow,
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
      summaryPayload: {
        channel: 'HOMETAX_CARD_SALES',
        rowCount: rows.length,
        totalAmount,
        supplyTotal: rows.reduce((sum, r) => {
          const v = r.vatAmount ?? 0;
          return sum + (r.amount - v);
        }, 0),
        vatTotal: rows.reduce((sum, r) => sum + (r.vatAmount ?? 0), 0),
      },
    };
  }

  private readTable(
    buffer: Buffer,
    mimeType: string,
    fileName: string,
  ): string[][] {
    if (fileName.endsWith('.csv') || mimeType.includes('csv')) {
      return parseCsvTable(buffer);
    }
    return parseExcelTable(buffer);
  }

  private formatDateKey(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private emptyResult(): ParserResult {
    return {
      parserId: this.parserId,
      parserVersion: this.parserVersion,
      rows: [],
      failedRows: [],
      periodKey: 'unknown',
      totalAmount: 0,
      rowCount: 0,
    };
  }
}
