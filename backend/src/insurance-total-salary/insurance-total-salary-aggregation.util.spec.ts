import { aggregateInsuranceTotalSalaryFromSnapshots } from './insurance-total-salary-aggregation.util';

describe('aggregateInsuranceTotalSalaryFromSnapshots', () => {
  const employee = {
    id: 'emp-1',
    name: '홍길동',
    isRepresentative: false,
    hiredAt: new Date('2024-01-01'),
    terminatedAt: new Date('2025-06-30'),
  };

  it('FILED 월 스냅샷만 직원별 연간 보수를 합산한다', () => {
    const result = aggregateInsuranceTotalSalaryFromSnapshots({
      fiscalYear: 2025,
      filedMonths: [1, 2],
      snapshots: [
        {
          employeeId: 'emp-1',
          month: 1,
          grossSalary: 3_000_000,
          employee,
        },
        {
          employeeId: 'emp-1',
          month: 2,
          grossSalary: 3_100_000,
          employee,
        },
        {
          employeeId: 'emp-1',
          month: 3,
          grossSalary: 9_999_999,
          employee,
        },
      ] as never,
    });

    expect(result.employees).toHaveLength(1);
    expect(result.employees[0]).toMatchObject({
      payeeName: '홍길동',
      monthCount: 2,
      annualGrossSalary: 6_100_000,
      isTerminated: true,
      isMidYearResignation: true,
    });
    expect(result.totals.totalSalary).toBe(6_100_000);
    expect(result.missingMonths).toContain(3);
  });
});
