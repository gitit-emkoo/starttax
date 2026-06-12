import { HttpStatus } from '@nestjs/common';
import { TransactionSourceType } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { FileParserContext } from '../interfaces/file-parser.interface';
import {
  ParserFailedRow,
  ParserOutputRow,
  ParserResult,
} from '../types/parser-output.row';
import { parseCsvTable } from '../utils/csv-table.utils';
import { parseExcelTable } from '../utils/excel-table.utils';
import {
  derivePeriodKey,
  findColumnIndex,
  parseAmountValue,
  parseDateValue,
} from '../utils/parse-field.utils';

const BANK_DATE_HEADERS = [
  '거래일시',
  '거래일자',
  '거래일',
  '일자',
  '날짜',
  'date',
  'transaction date',
];

/** 상세 거래처(기재내용) — 적요(채널명)보다 우선 */
const BANK_MERCHANT_DETAIL_HEADERS = [
  '기재내용',
  '거래기록사항',
  '거래내용',
  '거래내용1',
  '내용',
  '거래처',
  '상대방',
  '받는분',
  '보낸분',
  '의뢰인',
  '수취인',
  '메모',
  'merchant',
  '입금자',
  '출금자',
  '통장메모',
  '비고',
];

/** 적요·거래구분 등 요약 라벨 */
const BANK_MERCHANT_SUMMARY_HEADERS = ['적요', '거래구분'];

const BANK_MERCHANT_HEADERS = [
  ...BANK_MERCHANT_DETAIL_HEADERS,
  ...BANK_MERCHANT_SUMMARY_HEADERS,
];

const BANK_AMOUNT_HEADERS = ['금액', 'amount', '거래금액', '거래금액(원)'];

const BANK_WITHDRAW_HEADERS = [
  '출금금액',
  '출금금액(원)',
  '출금액',
  '출금',
  '출금(원)',
  '찾으신금액',
  '찾으신',
  '지급',
  '지급금액',
];

const BANK_DEPOSIT_HEADERS = [
  '입금금액',
  '입금금액(원)',
  '입금액',
  '입금',
  '입금(원)',
  '맡기신금액',
  '맡기신',
];

type BankTransactionDirection = 'WITHDRAW' | 'DEPOSIT' | 'UNKNOWN';

function findBankHeaderRowIndex(table: string[][]): number {
  const limit = Math.min(table.length, 50);
  for (let i = 0; i < limit; i++) {
    const headers = table[i].map((c) => String(c));
    const hasDate = findColumnIndex(headers, BANK_DATE_HEADERS) >= 0;
    const hasMerchant = findColumnIndex(headers, BANK_MERCHANT_HEADERS) >= 0;
    const hasAmount =
      findColumnIndex(headers, BANK_AMOUNT_HEADERS) >= 0 ||
      findColumnIndex(headers, BANK_WITHDRAW_HEADERS) >= 0 ||
      findColumnIndex(headers, BANK_DEPOSIT_HEADERS) >= 0;
    if (hasDate && hasMerchant && hasAmount) {
      return i;
    }
  }
  return -1;
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function resolveBankMerchantName(
  line: string[],
  headers: string[],
): string {
  const detailIdx = findColumnIndex(headers, BANK_MERCHANT_DETAIL_HEADERS);
  const summaryIdx = findColumnIndex(headers, BANK_MERCHANT_SUMMARY_HEADERS);
  const detail =
    detailIdx >= 0 ? String(line[detailIdx] ?? '').trim() : '';
  const summary =
    summaryIdx >= 0 ? String(line[summaryIdx] ?? '').trim() : '';
  return detail || summary || '통장거래';
}

function resolveBankAmountAndDirection(
  line: string[],
  withdrawIdx: number,
  depositIdx: number,
  amountIdx: number,
): { amount: number | null; direction: BankTransactionDirection } {
  if (withdrawIdx >= 0 || depositIdx >= 0) {
    const withdraw =
      withdrawIdx >= 0 ? parseAmountValue(line[withdrawIdx]) : null;
    const deposit = depositIdx >= 0 ? parseAmountValue(line[depositIdx]) : null;
    if (withdraw != null && withdraw !== 0) {
      return { amount: Math.abs(withdraw), direction: 'WITHDRAW' };
    }
    if (deposit != null && deposit !== 0) {
      return { amount: Math.abs(deposit), direction: 'DEPOSIT' };
    }
    return { amount: null, direction: 'UNKNOWN' };
  }
  if (amountIdx >= 0) {
    const parsed = parseAmountValue(line[amountIdx]);
    if (parsed == null || parsed === 0) {
      return { amount: parsed, direction: 'UNKNOWN' };
    }
    return {
      amount: Math.abs(parsed),
      direction: parsed < 0 ? 'WITHDRAW' : 'DEPOSIT',
    };
  }
  return { amount: null, direction: 'UNKNOWN' };
}

export class BankCsvParser {
  readonly parserId = 'bank-csv';
  readonly parserVersion = '1.1.0';
  readonly sourceType = TransactionSourceType.BANK_CSV;

  supports(ctx: FileParserContext): boolean {
    return ctx.sourceType === TransactionSourceType.BANK_CSV;
  }

  parse(ctx: FileParserContext): ParserResult {
    const table = this.readTable(ctx.buffer, ctx.mimeType, ctx.originalFileName);
    if (table.length < 2) {
      return this.emptyResult();
    }

    const headerRowIndex = findBankHeaderRowIndex(table);
    if (headerRowIndex < 0) {
      throw new AppException(
        ErrorCodes.FILE_PARSE_FAILED,
        '파일을 읽을 수 없습니다. 통장 거래내역(엑셀/CSV)을 그대로 업로드해 주세요.',
        HttpStatus.BAD_REQUEST,
        {
          hint: '일자·적요·출금/입금(또는 금액) 열이 있는지 확인해 주세요.',
        },
      );
    }

    const headers = table[headerRowIndex].map((c) => String(c));
    const dateIdx = findColumnIndex(headers, BANK_DATE_HEADERS);
    const amountIdx = findColumnIndex(headers, BANK_AMOUNT_HEADERS);
    const withdrawIdx = findColumnIndex(headers, BANK_WITHDRAW_HEADERS);
    const depositIdx = findColumnIndex(headers, BANK_DEPOSIT_HEADERS);

    const rows: ParserOutputRow[] = [];
    const failedRows: ParserFailedRow[] = [];
    const dates: Date[] = [];
    let totalAmount = 0;

    for (let i = headerRowIndex + 1; i < table.length; i++) {
      const line = table[i];
      if (line.every((cell) => String(cell ?? '').trim() === '')) {
        continue;
      }

      const rawRow = Object.fromEntries(
        headers.map((h, idx) => [h, line[idx] ?? '']),
      );

      const date = parseDateValue(line[dateIdx]);
      const merchant = resolveBankMerchantName(line, headers);
      const { amount, direction } = resolveBankAmountAndDirection(
        line,
        withdrawIdx,
        depositIdx,
        amountIdx,
      );

      if (!date || amount == null || amount === 0) {
        failedRows.push({
          rowNumber: i + 1,
          rawPayload: rawRow,
          errorCode: 'FILE_PARSE_ROW_FAILED',
          errorMessage: '날짜·금액을 읽을 수 없거나 금액이 0원입니다.',
        });
        continue;
      }

      dates.push(date);
      totalAmount += amount;
      rows.push({
        transactionDate: formatDateKey(date),
        merchantName: merchant,
        amount,
        sourceType: this.sourceType,
        sourceFileId: ctx.sourceFileId,
        rawPayload: { ...rawRow, __direction: direction },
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

  protected readTable(
    buffer: Buffer,
    mimeType: string,
    fileName: string,
  ): string[][] {
    if (
      mimeType.includes('spreadsheet') ||
      fileName.endsWith('.xlsx') ||
      fileName.endsWith('.xls')
    ) {
      return parseExcelTable(buffer);
    }
    return parseCsvTable(buffer);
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
