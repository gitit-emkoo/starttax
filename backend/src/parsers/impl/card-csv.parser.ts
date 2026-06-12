import { TransactionSourceType } from '@prisma/client';
import * as XLSX from 'xlsx';
import { parseCsvTable } from '../utils/csv-table.utils';
import { TabularTransactionParser } from './tabular-transaction.parser';
import { findHeaderRowIndex } from '../utils/parse-field.utils';

export class CardCsvParser extends TabularTransactionParser {
  readonly parserId = 'card-csv';
  readonly parserVersion = '1.0.0';
  readonly sourceType = TransactionSourceType.CARD_CSV;
  readonly requiredColumnGroups = [
    ['승인일시', '승인일자', '승인일', '거래일', '이용일', '일자', 'date'],
    ['가맹점', '가맹점명', 'merchant', '사용처', '적요'],
    ['승인금액', '이용금액', '금액', 'amount'],
  ];
  readonly columnMap = {
    // 짧은 '일자'를 앞에 두면 '취소일자'에 잘못 매핑될 수 있어 우선순위를 뒤로 둔다.
    date: ['승인일시', '승인일자', '승인일', '거래일', '이용일', '일자', 'date'],
    merchant: ['가맹점', '가맹점명', 'merchant', '사용처', '적요'],
    // 짧은 '금액'을 앞에 두면 '취소금액'에 잘못 매핑될 수 있어 우선순위를 뒤로 둔다.
    amount: ['승인금액', '이용금액', '금액', 'amount'],
    vat: ['부가세', 'vat'],
  };

  protected readTable(buffer: Buffer, mimeType: string, fileName: string): string[][] {
    if (
      mimeType.includes('spreadsheet') ||
      fileName.endsWith('.xlsx') ||
      fileName.endsWith('.xls')
    ) {
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const nonEmptyRowsBySheet = workbook.SheetNames.map((sheetName) => {
        const sheet = workbook.Sheets[sheetName];
        const rows = XLSX.utils.sheet_to_json<string[]>(sheet, {
          header: 1,
          defval: '',
          raw: false,
        }) as string[][];
        return rows.filter((row) =>
          row.some((cell) => String(cell).trim() !== ''),
        );
      });

      const matched = nonEmptyRowsBySheet.find(
        (rows) => findHeaderRowIndex(rows, this.requiredColumnGroups) >= 0,
      );
      if (matched) {
        return matched;
      }

      return nonEmptyRowsBySheet[0] ?? [];
    }
    return parseCsvTable(buffer);
  }
}
