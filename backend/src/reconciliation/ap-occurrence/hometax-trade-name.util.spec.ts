import {
  extractRepresentativeFromRawPayload,
  extractSalesTradeNameFromRawPayload,
  extractTradeNameFromRawPayload,
  findSalesTradeNameColumnIndex,
  resolveApDisplayMerchantName,
  resolveTradeNameForApRow,
  resolveTradeNameForArRow,
} from './hometax-trade-name.util';

describe('resolveTradeNameForApRow', () => {
  it('공급자사업자등록번호만 merchant에 잡힌 경우 rawPayload 상호로 복구', () => {
    const result = resolveTradeNameForApRow({
      merchantCell: '347-88-02318',
      businessNumberCell: '3478802318',
      rawPayload: {
        공급자사업자등록번호: '3478802318',
        공급자상호: '○○임대',
      },
    });
    expect(result.tradeName).toBe('○○임대');
    expect(result.businessNumber).toBe('3478802318');
  });
});

describe('resolveApDisplayMerchantName', () => {
  it('Vendor 상호 우선', () => {
    expect(
      resolveApDisplayMerchantName({
        merchantName: '347-88-02318',
        vendorTradeName: '테스트상호',
      }),
    ).toBe('테스트상호');
  });

  it('rawPayload에서 상호 추출', () => {
    expect(
      resolveApDisplayMerchantName({
        merchantName: '347-88-02318',
        rawPayload: { 공급자상호: 'ABC주식회사' },
      }),
    ).toBe('ABC주식회사');
  });
});

describe('extractTradeNameFromRawPayload', () => {
  it('공급자 상호 키 인식', () => {
    expect(
      extractTradeNameFromRawPayload({ '공급자 상호': '볼타 주식회사' }),
    ).toBe('볼타 주식회사');
  });
});

describe('extractRepresentativeFromRawPayload', () => {
  it('대표자명 컬럼 인식', () => {
    expect(
      extractRepresentativeFromRawPayload({
        공급자상호: '박소정1018',
        대표자명: '박나루',
      }),
    ).toBe('박나루');
  });
});

describe('extractSalesTradeNameFromRawPayload', () => {
  it('공급받는자 이메일 컬럼은 무시하고 상호를 사용', () => {
    expect(
      extractSalesTradeNameFromRawPayload({
        '공급받는자 이메일1': 'xelexgolf@naver.com',
        상호: '제렉스스포츠주식회사',
        공급자상호: '케이더블유씨씨주식회사',
      }),
    ).toBe('제렉스스포츠주식회사');
  });
});

describe('findSalesTradeNameColumnIndex', () => {
  it('이메일 컬럼보다 상호 컬럼을 선택', () => {
    const headers = [
      '공급자상호',
      '상호',
      '공급받는자 이메일1',
      '합계금액',
    ];
    expect(findSalesTradeNameColumnIndex(headers)).toBe(1);
  });

  it('매출 세금계산서 목록 — 공급받는자 사업자번호 다음 상호 열', () => {
    const headers = [
      '작성일자',
      '공급자사업자등록번호',
      '공급자상호',
      '공급자대표자명',
      '공급받는자사업자등록번호',
      '상호',
      '대표자명',
      '합계금액',
      '공급가액',
      '세액',
    ];
    expect(findSalesTradeNameColumnIndex(headers)).toBe(5);
  });
});

describe('resolveTradeNameForArRow — 매출 목록조회', () => {
  it('공급자상호 셀이 KWCC여도 raw 상호(공급받는자)로 복구', () => {
    const result = resolveTradeNameForArRow({
      merchantCell: '케이더블유씨씨주식회사',
      businessNumberCell: '5538101083',
      rawPayload: {
        작성일자: '2024-11-10',
        공급자상호: '케이더블유씨씨주식회사',
        공급받는자사업자등록번호: '553-81-01083',
        상호: '제넥스스포츠주식회사',
        대표자명: '박종린',
        합계금액: '11322300',
      },
    });
    expect(result.tradeName).toBe('제넥스스포츠주식회사');
    expect(result.businessNumber).toBe('5538101083');
  });
});

describe('resolveTradeNameForArRow', () => {
  it('merchant 셀이 이메일이면 rawPayload 상호로 복구', () => {
    const result = resolveTradeNameForArRow({
      merchantCell: 'xelexgolf@naver.com',
      rawPayload: {
        '공급받는자 이메일1': 'xelexgolf@naver.com',
        상호: '제렉스스포츠주식회사',
      },
    });
    expect(result.tradeName).toBe('제렉스스포츠주식회사');
  });
});
