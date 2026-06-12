import {
  buildDefaultSettlementAllocations,
  getCalendarMonthFromPaymentDate,
} from './card-settlement-allocation.util';

describe('card-settlement-allocation.util', () => {
  it('uses Seoul calendar month from payment date', () => {
    const d = new Date('2026-05-27T00:00:00.000Z');
    expect(getCalendarMonthFromPaymentDate(d)).toEqual({ year: 2026, month: 5 });
  });

  it('builds single line for full payment amount', () => {
    const lines = buildDefaultSettlementAllocations(
      new Date('2026-05-27T00:00:00.000Z'),
      623_423,
    );
    expect(lines).toEqual([{ year: 2026, month: 5, amount: 623_423 }]);
  });
});
