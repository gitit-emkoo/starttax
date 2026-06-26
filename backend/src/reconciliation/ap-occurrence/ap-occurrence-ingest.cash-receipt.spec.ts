import {
  JournalLineSide,
  TransactionProcessingKind,
  TransactionSourceType,
  UploadType,
  VatStatus,
} from '@prisma/client';
import { buildJournalEntryPlan } from '../../accounting/journal/journal-entry.builder';
import { CashReceiptParser } from '../../parsers/impl/cash-receipt.parser';

describe('Cash receipt purchase AP rail', () => {
  const parser = new CashReceiptParser();

  it('parses hometax-style cash receipt purchase row with business number', () => {
    const csv = [
      '승인일자,가맹점명,가맹점사업자번호,합계금액,부가세',
      '2026-05-10,○○식당,1234567890,11000,1000',
    ].join('\n');
    const buffer = Buffer.from(csv, 'utf-8');

    const result = parser.parse({
      sourceType: TransactionSourceType.CASH_RECEIPT,
      uploadType: UploadType.CASH_RECEIPT,
      buffer,
      mimeType: 'text/csv',
      originalFileName: 'cash-receipt-may.csv',
      sourceFileId: 'file-cash-1',
    });

    expect(result.rowCount).toBe(1);
    expect(result.rows[0]).toMatchObject({
      merchantName: '○○식당',
      amount: 11000,
      vatAmount: 1000,
      businessNumber: '1234567890',
      sourceType: TransactionSourceType.CASH_RECEIPT,
    });
  });

  it('builds expense + VAT / 미지급금 journal for AP_OCCURRENCE', () => {
    const plan = buildJournalEntryPlan({
      id: 'tx-cash',
      corporationId: 'c1',
      transactionDate: new Date('2026-05-10'),
      merchantName: '○○식당',
      amount: 11000,
      vatAmount: 1000,
      sourceType: TransactionSourceType.CASH_RECEIPT,
      processingKind: TransactionProcessingKind.AP_OCCURRENCE,
      vendorId: 'vendor-1',
      accountTitle: '복리후생비',
      subAccountTitle: '식대',
      vatStatus: VatStatus.DEDUCTIBLE,
    } as never);

    expect(plan.lines).toHaveLength(3);
    expect(plan.lines[2]).toMatchObject({
      accountTitle: '미지급금',
      side: JournalLineSide.CREDIT,
      amount: 11000,
    });
    expect(plan.lines.some((l) => l.accountTitle === '가수금')).toBe(false);
  });
});
