import { aggregateEmployedIncomeFromSnapshots } from './employed-income-aggregation.util';

describe('aggregateEmployedIncomeFromSnapshots', () => {
  it('FILED 월 스냅샷만 직원별·연간 합산한다', () => {
    const employee = {
      id: 'emp1',
      name: '홍길동',
      isRepresentative: false,
    } as const;

    const result = aggregateEmployedIncomeFromSnapshots({
      taxYear: 2026,
      filedMonths: [1, 2],
      snapshots: [
        {
          employeeId: 'emp1',
          month: 1,
          grossSalary: 3_000_000,
          nonTaxableAmount: 200_000,
          taxableSalary: 2_800_000,
          withholdingTax: 50_000,
          localTax: 5_000,
          employee,
        },
        {
          employeeId: 'emp1',
          month: 2,
          grossSalary: 3_000_000,
          nonTaxableAmount: 200_000,
          taxableSalary: 2_800_000,
          withholdingTax: 50_000,
          localTax: 5_000,
          employee,
        },
        {
          employeeId: 'emp1',
          month: 3,
          grossSalary: 3_000_000,
          nonTaxableAmount: 200_000,
          taxableSalary: 2_800_000,
          withholdingTax: 50_000,
          localTax: 5_000,
          employee,
        },
      ] as never[],
    });

    expect(result.employees).toHaveLength(1);
    expect(result.employees[0]?.monthCount).toBe(2);
    expect(result.employees[0]?.grossSalary).toBe(6_000_000);
    expect(result.employees[0]?.withholdingTax).toBe(100_000);
    expect(result.missingMonths).toContain(3);
    expect(result.filedMonths).toEqual([1, 2]);
  });
});
