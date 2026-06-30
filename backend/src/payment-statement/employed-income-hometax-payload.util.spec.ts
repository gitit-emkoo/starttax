import { buildEmployedIncomeHometaxPayload } from './employed-income-hometax-payload.util';
import type { EmployedIncomeAggregation } from './employed-income-aggregation.util';

function sampleAggregation(
  overrides: Partial<EmployedIncomeAggregation> = {},
): EmployedIncomeAggregation {
  return {
    taxYear: 2025,
    filedMonths: [1, 2, 3],
    missingMonths: [4, 5, 6, 7, 8, 9, 10, 11, 12],
    employees: [
      {
        employeeId: 'e1',
        payeeName: '홍길동',
        isRepresentative: true,
        monthCount: 3,
        grossSalary: 15_000_000,
        nonTaxableAmount: 600_000,
        taxableSalary: 14_400_000,
        withholdingTax: 450_000,
        localTax: 45_000,
        isMidYearResignation: false,
      },
    ],
    totals: {
      employeeCount: 1,
      grossSalary: 15_000_000,
      nonTaxableAmount: 600_000,
      taxableSalary: 14_400_000,
      withholdingTax: 450_000,
      localTax: 45_000,
    },
    ...overrides,
  };
}

describe('buildEmployedIncomeHometaxPayload', () => {
  it('maps FILED ledger totals to Hometax field codes', () => {
    const payload = buildEmployedIncomeHometaxPayload(sampleAggregation());

    expect(payload.form).toBe('EMPLOYED_INCOME');
    expect(payload.setupLines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '제출대상', value: '정기제출' }),
        expect.objectContaining({ label: '귀속년도', value: '2025년' }),
        expect.objectContaining({ label: '제출년월', value: '2026년 3월' }),
      ]),
    );

    const fields = payload.employeeBlocks[0]!.fields;
    expect(fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: '(6)', label: '성명', value: '홍길동' }),
        expect.objectContaining({
          code: '(13)',
          label: '급여',
          value: '15000000원',
        }),
        expect.objectContaining({
          code: '(20)',
          label: '비과세소득계',
          value: '600000원',
        }),
        expect.objectContaining({
          code: '(21)',
          label: '총급여',
          value: '15000000원',
        }),
        expect.objectContaining({
          code: '(79)',
          label: '소득세',
          value: '450000원',
        }),
        expect.objectContaining({
          code: '(80)',
          label: '지방소득세',
          value: '45000원',
        }),
        expect.objectContaining({
          code: '(77)',
          label: '차가감징수세액(계)',
          value: '495000원',
        }),
      ]),
    );

    expect(payload.summaryLines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: '(77)',
          label: '차가감징수세액 합계',
          value: '495000원',
        }),
      ]),
    );

    expect(payload.footnotes.some((n) => n.includes('보강'))).toBe(false);
    expect(payload.guideMessage).toContain('2025년');
  });

  it('omits (20) when non-taxable is zero', () => {
    const agg = sampleAggregation({
      employees: [
        {
          ...sampleAggregation().employees[0]!,
          nonTaxableAmount: 0,
        },
      ],
    });
    const fields = buildEmployedIncomeHometaxPayload(agg).employeeBlocks[0]!
      .fields;
    expect(fields.some((f) => f.code === '(20)')).toBe(false);
  });

  it('adds mid-year resignation hint when flagged', () => {
    const agg = sampleAggregation({
      employees: [
        {
          ...sampleAggregation().employees[0]!,
          isMidYearResignation: true,
        },
      ],
    });
    const fields = buildEmployedIncomeHometaxPayload(agg).employeeBlocks[0]!
      .fields;
    expect(fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: '연말정산구분',
          value: '중도퇴사',
        }),
      ]),
    );
  });
});
