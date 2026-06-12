import {
  assignVendorDepositKinds,
  resolveNamedVendorCollectionKind,
} from './ar-payment-matching.util';

const vendor = {
  vendorId: 'v1',
  tradeName: '박나루',
  aliases: [],
  balance: 1_000_000,
  occurrenceMonthKeys: [202606],
};

describe('resolveNamedVendorCollectionKind', () => {
  it('잔액 이내 첫 입금 → AR_COLLECTION', () => {
    expect(
      resolveNamedVendorCollectionKind(
        {
          bankText: '박나루',
          amount: 500_000,
          paymentDate: new Date('2026-06-10'),
        },
        vendor,
        false,
      ),
    ).toBe('AR_COLLECTION');
  });

  it('같은 배치에 이미 수금 후보 → ADVANCE_RECEIVED', () => {
    expect(
      resolveNamedVendorCollectionKind(
        {
          bankText: '박나루',
          amount: 500_000,
          paymentDate: new Date('2026-06-10'),
        },
        vendor,
        true,
      ),
    ).toBe('ADVANCE_RECEIVED');
  });
});

describe('assignVendorDepositKinds', () => {
  it('잔액 범위 입금만 AR_COLLECTION, 초과분 ADVANCE_RECEIVED', () => {
    const assignments = assignVendorDepositKinds(
      [
        {
          rowId: 'd1',
          bankText: '박나루',
          amount: 600_000,
          paymentDate: new Date('2026-06-01'),
        },
        {
          rowId: 'd2',
          bankText: '박나루',
          amount: 500_000,
          paymentDate: new Date('2026-06-02'),
        },
      ],
      vendor,
      1_000_000,
    );
    expect(assignments).toEqual([
      { rowId: 'd1', vendorId: 'v1', kind: 'AR_COLLECTION' },
      { rowId: 'd2', vendorId: 'v1', kind: 'ADVANCE_RECEIVED' },
    ]);
  });
});
