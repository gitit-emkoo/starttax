import { TransactionSourceType, UploadType } from '@prisma/client';
import { BankCsvParser } from './bank-csv.parser';

describe('BankCsvParser', () => {
  const parser = new BankCsvParser();

  function ctx(csv: string) {
    return {
      buffer: Buffer.from(csv, 'utf-8'),
      mimeType: 'text/csv',
      originalFileName: 'bank.csv',
      sourceType: TransactionSourceType.BANK_CSV,
      uploadType: UploadType.BANK_CSV,
      sourceFileId: 'file-1',
    };
  }

  it('parses 출금/입금 split columns (신한·국민 형)', () => {
    const csv = `계좌번호,123-456
거래일자,적요,출금,입금,잔액
2026-05-25,신한카드대금,800000,,1000000
2026-05-20,이체입금,,500000,1800000`;

    const result = parser.parse(ctx(csv));
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].merchantName).toBe('신한카드대금');
    expect(result.rows[0].amount).toBe(800000);
    expect(result.rows[0].rawPayload.__direction).toBe('WITHDRAW');
    expect(result.rows[1].amount).toBe(500000);
    expect(result.rows[1].rawPayload.__direction).toBe('DEPOSIT');
  });

  it('parses 우리은행 style columns (찾으신/맡기신 + 기재내용)', () => {
    const csv = `거래내역 조회
계좌번호,1002-444-167913
거래일시,적요,기재내용,찾으신금액,맡기신금액,거래후잔액
2026.05.27 13:27,인터넷,케이더블유씨씨주식,,661550,2038127
2026.05.27 11:40,우리카드,우리카드결제,623423,,1376577
2026.05.27 11:40,모바일,사무실 임차료,500000,,976577`;

    const result = parser.parse(ctx(csv));
    expect(result.rows).toHaveLength(3);

    expect(result.rows[0].rawPayload.__direction).toBe('DEPOSIT');
    expect(result.rows[0].merchantName).toBe('케이더블유씨씨주식');

    expect(result.rows[1].rawPayload.__direction).toBe('WITHDRAW');
    expect(result.rows[1].merchantName).toBe('우리카드결제');
    expect(result.rows[1].amount).toBe(623423);

    expect(result.rows[2].rawPayload.__direction).toBe('WITHDRAW');
    expect(result.rows[2].merchantName).toBe('사무실 임차료');
    expect(result.rows[2].amount).toBe(500000);
  });

  it('parses NH bank style (거래내용 channel + 거래기록사항 store)', () => {
    const csv = `계좌번호,351-1266-3418-33
거래일자,출금금액,입금금액,거래후잔액,거래내용,거래기록사항
2026/05/28,40940,,552843,NH체크,트레이더스홀세일클럽동탄점
2026/05/28,,51372,593783,실시간이체,스마트스토어정
2026/05/22,182030,,552843,S-국민은행,더블유스페이스 관리`;

    const result = parser.parse(ctx(csv));
    expect(result.rows).toHaveLength(3);

    expect(result.rows[0].merchantName).toBe('트레이더스홀세일클럽동탄점');
    expect(result.rows[0].rawPayload.거래내용).toBe('NH체크');
    expect(result.rows[0].rawPayload.__direction).toBe('WITHDRAW');

    expect(result.rows[1].rawPayload.__direction).toBe('DEPOSIT');

    expect(result.rows[2].merchantName).toBe('더블유스페이스 관리');
    expect(result.rows[2].amount).toBe(182_030);
  });

  it('parses single amount column', () => {
    const csv = `거래일,적요,금액
2026-05-01,테스트,-12000`;

    const result = parser.parse(ctx(csv));
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].amount).toBe(12000);
    expect(result.rows[0].rawPayload.__direction).toBe('WITHDRAW');
  });
});
