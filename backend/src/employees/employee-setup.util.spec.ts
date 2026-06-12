import {
  attributionMonthFromDate,
  resolveEmployeeSetupSection,
} from './employee-setup.util';

describe('resolveEmployeeSetupSection', () => {
  const filed = new Set(['2026-05']);

  it('대표·미퇴사 → ACTIVE', () => {
    expect(
      resolveEmployeeSetupSection(
        { isRepresentative: true, terminatedAt: null },
        filed,
      ),
    ).toBe('ACTIVE');
    expect(
      resolveEmployeeSetupSection(
        { isRepresentative: false, terminatedAt: null },
        filed,
      ),
    ).toBe('ACTIVE');
  });

  it('퇴사월 FILED 전 → ACTIVE', () => {
    expect(
      resolveEmployeeSetupSection(
        {
          isRepresentative: false,
          terminatedAt: new Date('2026-05-31T00:00:00.000Z'),
        },
        new Set(),
      ),
    ).toBe('ACTIVE');
  });

  it('퇴사월 FILED 후 → RESIGNED', () => {
    expect(
      resolveEmployeeSetupSection(
        {
          isRepresentative: false,
          terminatedAt: new Date('2026-05-31T00:00:00.000Z'),
        },
        filed,
      ),
    ).toBe('RESIGNED');
  });

  it('attributionMonthFromDate UTC', () => {
    expect(
      attributionMonthFromDate(new Date('2026-05-31T00:00:00.000Z')),
    ).toEqual({ year: 2026, month: 5 });
  });
});
