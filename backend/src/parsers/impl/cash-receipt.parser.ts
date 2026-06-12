import { TransactionSourceType } from '@prisma/client';
import { parseCsvTable } from '../utils/csv-table.utils';
import { parseExcelTable } from '../utils/excel-table.utils';
import { TabularTransactionParser } from './tabular-transaction.parser';

export class CashReceiptParser extends TabularTransactionParser {
  readonly parserId = 'cash-receipt';
  readonly parserVersion = '1.0.0';
  readonly sourceType = TransactionSourceType.CASH_RECEIPT;
  readonly requiredColumnGroups = [
    ['일자', '거래일', 'date'],
    ['가맹점', 'merchant', '상호'],
    ['금액', 'amount', '합계'],
  ];
  readonly columnMap = {
    date: ['일자', '거래일', 'date'],
    merchant: ['가맹점', 'merchant', '상호', '거래처'],
    amount: ['금액', 'amount', '합계'],
    vat: ['부가세', 'vat'],
  };

  protected readTable(buffer: Buffer, mimeType: string, fileName: string): string[][] {
    if (fileName.endsWith('.pdf')) {
      return [];
    }
    if (fileName.endsWith('.csv') || mimeType.includes('csv')) {
      return parseCsvTable(buffer);
    }
    return parseExcelTable(buffer);
  }
}
