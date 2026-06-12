import { CorporationCardType, TransactionSourceType } from '@prisma/client';
import {
  extractBankCardLast4Hints,
  getBankTransactionDirection,
  matchesCardIssuer,
  resolveBankCardUploadAction,
} from './bank-card-upload-routing';

const linkedBankId = 'bank-linked-1';
const otherBankId = 'bank-other-2';

const cards = [
  {
    id: 'card-check-1',
    cardType: CorporationCardType.CHECK,
    issuerKey: '농협',
    linkedBankAccountId: linkedBankId,
    isActive: true,
  },
  {
    id: 'card-credit-1',
    cardType: CorporationCardType.CREDIT,
    issuerKey: '현대',
    issuerName: '현대카드',
    cardNumberLast4: '1234',
    linkedBankAccountId: linkedBankId,
    isActive: true,
  },
];

function baseInput(overrides: Partial<Parameters<typeof resolveBankCardUploadAction>[0]> = {}) {
  return {
    sourceType: TransactionSourceType.BANK_CSV,
    direction: 'WITHDRAW' as const,
    merchantName: '농협체크',
    amount: 50_000,
    uploadBankAccountId: linkedBankId,
    registeredCards: cards,
    ...overrides,
  };
}

describe('bank-card-upload-routing', () => {
  it('CHECK + linked bank match → BANK_DUPLICATE_IGNORED', () => {
    const action = resolveBankCardUploadAction(
      baseInput({ merchantName: '농협체크출금' }),
    );
    expect(action).toEqual({ kind: 'BANK_DUPLICATE_IGNORED' });
  });

  it('CHECK + different bank → KEEP_EXPENSE_OCCURRENCE', () => {
    const action = resolveBankCardUploadAction(
      baseInput({
        merchantName: '농협체크출금',
        uploadBankAccountId: otherBankId,
      }),
    );
    expect(action).toEqual({ kind: 'KEEP_EXPENSE_OCCURRENCE' });
  });

  it('CREDIT + linked bank + card keyword → BANK_SETTLEMENT_CANDIDATE', () => {
    const action = resolveBankCardUploadAction(
      baseInput({ merchantName: '현대카드대금', amount: -800_000 }),
    );
    expect(action.kind).toBe('BANK_SETTLEMENT_CANDIDATE');
    if (action.kind === 'BANK_SETTLEMENT_CANDIDATE') {
      expect(action.matchedCardId).toBe('card-credit-1');
      expect(action.settlementAmount).toBe(800_000);
    }
  });

  it('CREDIT + other bank → KEEP (연결 통장 불일치)', () => {
    const action = resolveBankCardUploadAction(
      baseInput({
        merchantName: '현대카드대금',
        amount: -500_000,
        uploadBankAccountId: otherBankId,
      }),
    );
    expect(action).toEqual({ kind: 'KEEP_EXPENSE_OCCURRENCE' });
  });

  it('카드 키워드만·등록 카드 없음 → KEEP_EXPENSE_OCCURRENCE', () => {
    const action = resolveBankCardUploadAction(
      baseInput({
        merchantName: '우리카드결제',
        amount: 51_600,
        uploadBankAccountId: linkedBankId,
        registeredCards: [],
        rawPayload: { 적요: '우리카드', 기재내용: '우리카드결제', __direction: 'WITHDRAW' },
      }),
    );
    expect(action).toEqual({ kind: 'KEEP_EXPENSE_OCCURRENCE' });
  });

  it('우리카드 기재 + 신한 등록(연결 통장) → KEEP (카드사 불일치)', () => {
    const action = resolveBankCardUploadAction(
      baseInput({
        merchantName: '우리카드결제',
        amount: 59_130,
        rawPayload: { 적요: '우리카드', __direction: 'WITHDRAW' },
        registeredCards: [
          {
            id: 'card-credit-shinhan',
            cardType: CorporationCardType.CREDIT,
            issuerKey: '신한',
            issuerName: '신한카드',
            cardNumberLast4: '5678',
            linkedBankAccountId: linkedBankId,
            isActive: true,
          },
        ],
      }),
    );
    expect(action).toEqual({ kind: 'KEEP_EXPENSE_OCCURRENCE' });
  });

  it('KT expense withdraw stays EXPENSE_OCCURRENCE', () => {
    const action = resolveBankCardUploadAction(
      baseInput({ merchantName: 'KT', amount: -20_000 }),
    );
    expect(action).toEqual({ kind: 'KEEP_EXPENSE_OCCURRENCE' });
  });

  it('Google deposit → BANK_DUPLICATE_IGNORED', () => {
    const action = resolveBankCardUploadAction(
      baseInput({
        direction: 'DEPOSIT',
        merchantName: '구글',
        amount: 400_000,
      }),
    );
    expect(action).toEqual({ kind: 'BANK_DUPLICATE_IGNORED' });
  });

  it('parses __direction from raw payload', () => {
    expect(
      getBankTransactionDirection({ __direction: 'WITHDRAW' }),
    ).toBe('WITHDRAW');
    expect(getBankTransactionDirection({ __direction: 'DEPOSIT' })).toBe(
      'DEPOSIT',
    );
  });

  it('matchesCardIssuer', () => {
    expect(matchesCardIssuer('현대카드대금', '현대')).toBe(true);
    expect(matchesCardIssuer('스타벅스', '현대')).toBe(false);
  });

  it('NH bank: NH체크 in 거래내용 + store in merchantName → CHECK duplicate ignored', () => {
    const action = resolveBankCardUploadAction(
      baseInput({
        merchantName: '트레이더스홀세일클럽동탄점',
        amount: 40_940,
        rawPayload: {
          거래내용: 'NH체크',
          거래기록사항: '트레이더스홀세일클럽동탄점',
          __direction: 'WITHDRAW',
        },
      }),
    );
    expect(action).toEqual({ kind: 'BANK_DUPLICATE_IGNORED' });
  });

  it('CREDIT 우리신용 issuerKey + 우리카드결제 → BANK_SETTLEMENT_CANDIDATE', () => {
    const action = resolveBankCardUploadAction(
      baseInput({
        merchantName: '우리카드결제',
        amount: 623_423,
        registeredCards: [
          ...cards,
          {
            id: 'card-credit-woori',
            cardType: CorporationCardType.CREDIT,
            issuerKey: '우리신용',
            issuerName: '우리카드',
            cardNumberLast4: '9999',
            linkedBankAccountId: linkedBankId,
            isActive: true,
          },
        ],
      }),
    );
    expect(action.kind).toBe('BANK_SETTLEMENT_CANDIDATE');
    if (action.kind === 'BANK_SETTLEMENT_CANDIDATE') {
      expect(action.matchedCardId).toBe('card-credit-woori');
    }
  });

  it('issuer ambiguous (2 CREDIT match) → KEEP_EXPENSE_OCCURRENCE', () => {
    const action = resolveBankCardUploadAction(
      baseInput({
        merchantName: '신한삼성카드대금',
        amount: 500_000,
        registeredCards: [
          {
            id: 'card-credit-shinhan',
            cardType: CorporationCardType.CREDIT,
            issuerKey: '신한',
            issuerName: '신한카드',
            cardNumberLast4: '1111',
            linkedBankAccountId: linkedBankId,
            isActive: true,
          },
          {
            id: 'card-credit-samsung',
            cardType: CorporationCardType.CREDIT,
            issuerKey: '삼성',
            issuerName: '삼성카드',
            cardNumberLast4: '2222',
            linkedBankAccountId: linkedBankId,
            isActive: true,
          },
        ],
        rawPayload: {
          거래내용: '카드대금',
          __direction: 'WITHDRAW',
        },
      }),
    );
    expect(action).toEqual({ kind: 'KEEP_EXPENSE_OCCURRENCE' });
  });

  it('same bank 2 CREDIT + last4 in text → matched card', () => {
    const action = resolveBankCardUploadAction(
      baseInput({
        merchantName: '신한삼성카드대금 *2222',
        amount: 300_000,
        registeredCards: [
          {
            id: 'card-credit-shinhan',
            cardType: CorporationCardType.CREDIT,
            issuerKey: '신한',
            issuerName: '신한카드',
            cardNumberLast4: '1111',
            linkedBankAccountId: linkedBankId,
            isActive: true,
          },
          {
            id: 'card-credit-samsung',
            cardType: CorporationCardType.CREDIT,
            issuerKey: '삼성',
            issuerName: '삼성카드',
            cardNumberLast4: '2222',
            linkedBankAccountId: linkedBankId,
            isActive: true,
          },
        ],
        rawPayload: {
          거래내용: '카드대금',
          __direction: 'WITHDRAW',
        },
      }),
    );
    expect(action.kind).toBe('BANK_SETTLEMENT_CANDIDATE');
    if (action.kind === 'BANK_SETTLEMENT_CANDIDATE') {
      expect(action.matchedCardId).toBe('card-credit-samsung');
    }
  });

  it('extractBankCardLast4Hints', () => {
    expect(extractBankCardLast4Hints('신한카드 *1234 결제')).toEqual([
      '1234',
    ]);
  });
});
