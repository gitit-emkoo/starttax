import { TransactionSourceType, UploadType } from '@prisma/client';
import * as XLSX from 'xlsx';
import { CardCsvParser } from './card-csv.parser';
import { findColumnIndex, parseDateValue } from '../utils/parse-field.utils';

describe('CardCsvParser', () => {
  const parser = new CardCsvParser();

  function ctx(csv: string) {
    return {
      buffer: Buffer.from(csv, 'utf-8'),
      mimeType: 'text/csv',
      originalFileName: 'card.csv',
      sourceType: TransactionSourceType.CARD_CSV,
      uploadType: UploadType.CARD_CSV,
      sourceFileId: 'file-card-1',
    };
  }

  function excelCtx(rowsBySheet: Record<string, string[][]>) {
    const wb = XLSX.utils.book_new();
    for (const [sheetName, rows] of Object.entries(rowsBySheet)) {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, sheetName);
    }
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
    return {
      buffer,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      originalFileName: 'card.xlsx',
      sourceType: TransactionSourceType.CARD_CSV,
      uploadType: UploadType.CARD_CSV,
      sourceFileId: 'file-card-2',
    };
  }

  it('parses 우리카드 style headers with 승인일시/가맹점명/승인금액', () => {
    const csv = `승인일시,승인카드,이용카드,승인번호,가맹점명,승인금액,최종입자취소금액
2026.05.26 00:32:51,카드의정석 NEW 우리V카드,V983,68776322,KCP-파일공유,"11,000",-
2026.05.23 00:01:09,카드의정석 NEW 우리V카드,V983,49094758,맥도날드,"2,600",-`;

    const result = parser.parse(ctx(csv));

    expect(result.failedRows).toHaveLength(0);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].transactionDate).toBe('2026-05-26');
    expect(result.rows[0].merchantName).toBe('KCP-파일공유');
    expect(result.rows[0].amount).toBe(11000);
    expect(result.rows[1].amount).toBe(2600);
  });

  it('selects matching sheet when first sheet is not transaction sheet', () => {
    const result = parser.parse(
      excelCtx({
        요약: [
          ['우리카드 이용내역'],
          ['조회기간', '2026-05-01~2026-05-31'],
        ],
        승인: [
          ['승인일시', '가맹점명', '승인금액'],
          ['2026.05.26 00:32:51', 'KCP-파일공유', '11,000'],
        ],
      }),
    );

    expect(result.failedRows).toHaveLength(0);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].merchantName).toBe('KCP-파일공유');
    expect(result.rows[0].amount).toBe(11000);
  });

  it('parses 우리카드 headers containing line breaks and tabs', () => {
    const headers = [
      '승인\r\n일시',
      '취소일자\r\n취소금액',
      '승인카드',
      '이용카드\t\t',
      '승인번호',
      '가맹점명',
      '승인금액\t\t\t',
      '이용구분\r\n(개월수)',
    ];
    expect(findColumnIndex(headers, parser.columnMap.date)).toBe(0);
    expect(findColumnIndex(headers, parser.columnMap.merchant)).toBe(5);
    expect(findColumnIndex(headers, parser.columnMap.amount)).toBe(6);
    expect(parseDateValue('2026.05.26\r\n00:32:51')).not.toBeNull();

    const result = parser.parse(
      excelCtx({
        승인: [
          [
            '승인\r\n일시',
            '취소일자\r\n취소금액',
            '승인카드',
            '이용카드\t\t',
            '승인번호',
            '가맹점명',
            '승인금액\t\t\t',
            '이용구분\r\n(개월수)',
          ],
          [
            '2026.05.26\r\n00:32:51',
            '-',
            '카드의정석 NEW우리V카드',
            'V983',
            '68776322',
            'KCP-파일공유',
            '11,000',
            '일시',
          ],
        ],
      }),
    );

    expect(result.failedRows).toHaveLength(0);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].transactionDate).toBe('2026-05-26');
    expect(result.rows[0].merchantName).toBe('KCP-파일공유');
    expect(result.rows[0].amount).toBe(11000);
  });
});

