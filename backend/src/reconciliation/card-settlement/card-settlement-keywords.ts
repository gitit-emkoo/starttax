/** 카드대금 출금 적요·거래처 화이트리스트 (소문자 비교) */
export const CARD_SETTLEMENT_WHITELIST = [
  '신한카드',
  '삼성카드',
  'kb카드',
  '국민카드',
  '하나카드',
  '우리카드',
  'nh카드',
  '농협카드',
  '현대카드',
  '롯데카드',
  'bc카드',
  '카드대금',
  '카드결제',
  '카드출금',
  'card',
  'credit card',
] as const;

export const CARD_SETTLEMENT_BLACKLIST = [
  '급여',
  '원천',
  '대출',
  '이자',
  '국세',
  '지방세',
  '4대보험',
  '보험료',
  '임대',
  '보증',
  '세금',
  '환급',
] as const;

export const CARD_SETTLEMENT_MIN_AMOUNT_WON = 1_000;
