import { TransactionSourceType } from '@prisma/client';
import { HometaxCardSalesParser } from './hometax-card-sales.parser';

describe('HometaxCardSalesParser', () => {
  const parser = new HometaxCardSalesParser();

  it('parses 홈택스-style csv with 공급가액·세액', () => {
    const csv =
      '거래일자,카드사명,공급가액,세액,합계금액\n' +
      '2026-03-01,신한카드,100000,10000,110000\n';

    const result = parser.parse({
      buffer: Buffer.from(csv, 'utf-8'),
      mimeType: 'text/csv',
      originalFileName: 'card-sales.csv',
      uploadType: 'HOMETAX_CARD_SALES' as never,
      sourceType: TransactionSourceType.HOMETAX_CARD_SALES,
      sourceFileId: 'file-1',
      taxInvoiceDirection: null,
    });

    expect(result.rowCount).toBe(1);
    expect(result.rows[0]?.amount).toBe(110_000);
    expect(result.rows[0]?.vatAmount).toBe(10_000);
    expect(result.rows[0]?.merchantName).toBe('신한카드');
  });
});
