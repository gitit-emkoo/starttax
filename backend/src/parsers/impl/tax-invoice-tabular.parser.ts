import { TransactionSourceType } from '@prisma/client';
import {
  HOMETAX_BUSINESS_NUMBER_COLUMNS,
  HOMETAX_TRADE_NAME_COLUMNS,
} from '../../reconciliation/ap-occurrence/hometax-trade-name.util';
import { parseCsvTable } from '../utils/csv-table.utils';
import { parseExcelTable } from '../utils/excel-table.utils';
import { TabularTransactionParser } from './tabular-transaction.parser';

export class TaxInvoiceTabularParser extends TabularTransactionParser {
  readonly parserId = 'tax-invoice-tabular';
  readonly parserVersion = '1.1.0';
  readonly sourceType = TransactionSourceType.TAX_INVOICE;
  readonly requiredColumnGroups = [
    ['일자', '작성일', 'date', '작성일자'],
    ['공급자상호', '상호', '거래처', '상호명'],
    ['금액', '합계', 'amount', '합계금액'],
  ];
  readonly columnMap = {
    date: ['일자', '작성일', 'date', '작성일자'],
    merchant: HOMETAX_TRADE_NAME_COLUMNS,
    amount: ['합계금액', '금액', '합계', 'amount'],
    vat: ['세액', '부가세', 'vat'],
    businessNumber: HOMETAX_BUSINESS_NUMBER_COLUMNS,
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
