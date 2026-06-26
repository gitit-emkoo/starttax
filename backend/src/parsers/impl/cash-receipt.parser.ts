import { TransactionSourceType } from '@prisma/client';
import { parseCsvTable } from '../utils/csv-table.utils';
import { parseExcelTable } from '../utils/excel-table.utils';
import { TabularTransactionParser } from './tabular-transaction.parser';

/**
 * 홈택스 → 조회/발급 → 현금영수증 매입 엑셀 (docs/32 §2b)
 */
export class CashReceiptParser extends TabularTransactionParser {
  readonly parserId = 'cash-receipt';
  readonly parserVersion = '1.2.0';
  readonly sourceType = TransactionSourceType.CASH_RECEIPT;
  readonly requiredColumnGroups = [
    ['일자', '거래일', '승인일', '승인일자', 'date'],
    ['가맹점', 'merchant', '상호', '가맹점명', '가맹점상호'],
    ['금액', 'amount', '합계', '합계금액', '공급가액'],
  ];
  readonly columnMap = {
    date: ['일자', '거래일', '승인일', '승인일자', '거래일자', 'date'],
    merchant: [
      '가맹점',
      'merchant',
      '상호',
      '가맹점명',
      '가맹점상호',
      '거래처',
      '사업자명',
    ],
    amount: [
      '금액',
      'amount',
      '합계',
      '합계금액',
      '총금액',
      '승인금액',
      '거래금액',
    ],
    vat: ['부가세', 'vat', '세액', '부가가치세'],
    businessNumber: [
      '사업자등록번호',
      '사업자번호',
      '가맹점사업자번호',
      '가맹점사업자등록번호',
      '공급자사업자등록번호',
      '가맹점번호',
    ],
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
