import {
  assignSameBankTextSiblingPrepaid,
  assignVendorWithdrawalKinds,
  pickAmountOnlyUnnamedApMatch,
  pickApPaymentVendorMatch,
  resolveNamedVendorSettlementKind,
  type ApVendorMatchCandidate,
  type BankWithdrawalRow,
} from './ap-payment-matching.util';

const vendor: ApVendorMatchCandidate = {
  vendorId: 'v1',
  tradeName: '박소정1018',
  aliases: ['박나루'],
  balance: 606375,
  occurrenceMonthKeys: [202606],
};

describe('assignVendorWithdrawalKinds', () => {
  it('미지급 잔액 전액 1건 AP, 잉여 1건 PREPAID (금액 순서 무관)', () => {
    const baseDate = new Date('2026-06-01T13:27:00Z');
    const later = new Date('2026-06-01T13:28:00Z');

    const forward = assignVendorWithdrawalKinds(
      [
        {
          rowId: 'a',
          bankText: '박나루',
          amount: 606375,
          paymentDate: baseDate,
        },
        {
          rowId: 'b',
          bankText: '박나루',
          amount: 606376,
          paymentDate: later,
        },
      ],
      vendor,
      606375,
    );

    expect(forward.find((a) => a.rowId === 'a')?.kind).toBe('AP_PAYMENT');
    expect(forward.find((a) => a.rowId === 'b')?.kind).toBe('PREPAID');

    const reverse = assignVendorWithdrawalKinds(
      [
        {
          rowId: 'b',
          bankText: '박나루',
          amount: 606376,
          paymentDate: later,
        },
        {
          rowId: 'a',
          bankText: '박나루',
          amount: 606375,
          paymentDate: baseDate,
        },
      ],
      vendor,
      606375,
    );

    expect(reverse.find((a) => a.rowId === 'a')?.kind).toBe('AP_PAYMENT');
    expect(reverse.find((a) => a.rowId === 'b')?.kind).toBe('PREPAID');
  });

  it('미지급 잔액 초과 단건 출금은 PREPAID', () => {
    const result = assignVendorWithdrawalKinds(
      [
        {
          rowId: 'x',
          bankText: '박나루',
          amount: 606376,
          paymentDate: new Date('2026-06-01'),
        },
      ],
      vendor,
      606375,
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.kind).toBe('PREPAID');
  });
});

describe('resolveNamedVendorSettlementKind', () => {
  const bank = {
    bankText: '박나루',
    amount: 606375,
    paymentDate: new Date('2026-06-01'),
  };

  it('이름+금액≤잔액·AP 없음 → AP_PAYMENT', () => {
    expect(
      resolveNamedVendorSettlementKind(bank, vendor, false),
    ).toBe('AP_PAYMENT');
  });

  it('이름 맞고 배치에 AP 있음 → PREPAID', () => {
    expect(resolveNamedVendorSettlementKind(bank, vendor, true)).toBe(
      'PREPAID',
    );
  });

  it('이름 맞고 금액 초과 → PREPAID', () => {
    expect(
      resolveNamedVendorSettlementKind(
        { ...bank, amount: 606376 },
        vendor,
        false,
      ),
    ).toBe('PREPAID');
  });
});

describe('pickAmountOnlyUnnamedApMatch', () => {
  const vendorA: ApVendorMatchCandidate = {
    vendorId: 'a',
    tradeName: 'A거래처',
    aliases: [],
    balance: 100_000,
    occurrenceMonthKeys: [202606],
  };
  const vendorB: ApVendorMatchCandidate = {
    vendorId: 'b',
    tradeName: 'B거래처',
    aliases: [],
    balance: 100_000,
    occurrenceMonthKeys: [202606],
  };

  it('이름 매칭 없고 잔액=출금 Vendor 1명만 → 매칭', () => {
    const hit = pickAmountOnlyUnnamedApMatch(
      { bankText: '이체', amount: 100_000, paymentDate: new Date() },
      [vendorA, vendorB],
    );
    expect(hit).toBeNull();
  });

  it('이름이 A면 B로 금액만 매칭하지 않음', () => {
    const hit = pickAmountOnlyUnnamedApMatch(
      { bankText: 'A거래처', amount: 100_000, paymentDate: new Date() },
      [vendorA, vendorB],
    );
    expect(hit).toBeNull();
  });

  it('이름 없고 B만 10만 잔액 → B', () => {
    const hit = pickAmountOnlyUnnamedApMatch(
      { bankText: '이체출금', amount: 100_000, paymentDate: new Date() },
      [{ ...vendorA, balance: 50_000 }, vendorB],
    );
    expect(hit?.vendorId).toBe('b');
  });
});

describe('pickApPaymentVendorMatch', () => {
  it('금액만 같고 Vendor 2명이면 null', () => {
    const v1: ApVendorMatchCandidate = {
      vendorId: '1',
      tradeName: 'A',
      aliases: [],
      balance: 100_000,
      occurrenceMonthKeys: [],
    };
    const v2: ApVendorMatchCandidate = {
      ...v1,
      vendorId: '2',
      tradeName: 'B',
    };
    expect(
      pickApPaymentVendorMatch(
        { bankText: '이체', amount: 100_000, paymentDate: new Date() },
        [v1, v2],
      ),
    ).toBeNull();
  });
});

describe('assignSameBankTextSiblingPrepaid', () => {
  const withdrawals: BankWithdrawalRow[] = [
    {
      rowId: 'a',
      bankText: '박나루',
      amount: 606375,
      paymentDate: new Date('2026-06-01T13:27:00Z'),
    },
    {
      rowId: 'b',
      bankText: '박나루',
      amount: 606376,
      paymentDate: new Date('2026-06-01T13:28:00Z'),
    },
  ];

  it('AP 1건 뒤 같은 적요·기재내용 출금 → PREPAID (alias 없어도)', () => {
    const result = assignSameBankTextSiblingPrepaid(withdrawals, [
      { rowId: 'a', vendorId: 'v1', kind: 'AP_PAYMENT' },
    ]);
    expect(result.find((a) => a.rowId === 'b')?.kind).toBe('PREPAID');
  });
});
