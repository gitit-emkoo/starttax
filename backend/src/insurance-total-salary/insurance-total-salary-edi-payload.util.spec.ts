import { buildInsuranceTotalSalaryEdiPayload } from './insurance-total-salary-edi-payload.util';
import type { InsuranceTotalSalaryAggregation } from './insurance-total-salary-aggregation.util';

function sampleAggregation(
  overrides: Partial<InsuranceTotalSalaryAggregation> = {},
): InsuranceTotalSalaryAggregation {
  return {
    fiscalYear: 2025,
    filedMonths: [1, 2, 3],
    missingMonths: [4, 5, 6, 7, 8, 9, 10, 11, 12],
    employees: [
      {
        employeeId: 'e1',
        payeeName: '홍길동',
        isRepresentative: true,
        monthCount: 3,
        annualGrossSalary: 9_000_000,
        isTerminated: false,
        hiredAt: new Date('2024-03-01'),
        terminatedAt: null,
        isMidYearResignation: false,
      },
    ],
    dailyWorkerTotal: 0,
    under60HourTotal: 0,
    totals: {
      employeeCount: 1,
      totalSalary: 9_000_000,
    },
    ...overrides,
  };
}

describe('buildInsuranceTotalSalaryEdiPayload', () => {
  it('maps FILED ledger totals to EDI field labels', () => {
    const payload = buildInsuranceTotalSalaryEdiPayload(sampleAggregation());

    expect(payload.form).toBe('INSURANCE_TOTAL_SALARY');
    expect(payload.setupLines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: '보수총액신고',
          value: '보수총액신고 (10601)',
        }),
        expect.objectContaining({ label: '보험년도', value: '2025년' }),
        expect.objectContaining({ label: '작성방식', value: '화면입력' }),
      ]),
    );

    const fields = payload.employeeBlocks[0]!.fields;
    expect(fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ label: '성명', value: '홍길동' }),
        expect.objectContaining({
          label: '주민(외국인) 등록번호',
          value: 'EDI에서 입력',
        }),
        expect.objectContaining({
          label: '(산재) 연간보수총액',
          value: '9000000원',
        }),
        expect.objectContaining({
          label: '(고용)실업급여 연간보수총액',
          value: '9000000원',
        }),
        expect.objectContaining({
          label: '(고용)고용안정·직업능력 연간보수총액',
          value: '9000000원',
        }),
        expect.objectContaining({
          label: '산재 취득일(전입일)',
          value: '2024-03-01',
        }),
      ]),
    );

    expect(payload.summaryLines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: '일반근로자 보수총액 합계',
          value: '9000000원',
        }),
        expect.objectContaining({
          label: '일용근로자 — 산재보험 연간보수총액',
          value: '0원 (해당 없음)',
        }),
      ]),
    );

    expect(payload.footnotes.some((n) => n.includes('캡처'))).toBe(false);
    expect(payload.guideMessage).toContain('2025년');
  });

  it('adds transfer-out dates for mid-year resignation', () => {
    const agg = sampleAggregation({
      employees: [
        {
          ...sampleAggregation().employees[0]!,
          isTerminated: true,
          terminatedAt: new Date('2025-06-30'),
          isMidYearResignation: true,
        },
      ],
    });
    const fields = buildInsuranceTotalSalaryEdiPayload(agg).employeeBlocks[0]!
      .fields;
    expect(fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: '산재 전보일(전출일)',
          value: '2025-06-30',
        }),
        expect.objectContaining({
          label: '고용 전보일(전출일)',
          value: '2025-06-30',
        }),
      ]),
    );
  });

  it('notes zero employees for EDI no-target checkbox', () => {
    const payload = buildInsuranceTotalSalaryEdiPayload(
      sampleAggregation({ employees: [], totals: { employeeCount: 0, totalSalary: 0 } }),
    );
    expect(payload.footnotes.some((n) => n.includes('대상근로자 없음'))).toBe(
      true,
    );
  });
});
