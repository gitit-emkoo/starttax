import type { Employee, MonthlyPayrollSnapshot } from '@prisma/client';

export type EmployedIncomeEmployeeAggregate = {
  employeeId: string;
  payeeName: string;
  isRepresentative: boolean;
  monthCount: number;
  grossSalary: number;
  nonTaxableAmount: number;
  taxableSalary: number;
  withholdingTax: number;
  localTax: number;
  /** 귀속연도 중 퇴사 — 홈택스 연말정산구분 안내용 */
  isMidYearResignation: boolean;
};

export type EmployedIncomeAggregation = {
  taxYear: number;
  filedMonths: number[];
  missingMonths: number[];
  employees: EmployedIncomeEmployeeAggregate[];
  totals: {
    employeeCount: number;
    grossSalary: number;
    nonTaxableAmount: number;
    taxableSalary: number;
    withholdingTax: number;
    localTax: number;
  };
};

type SnapshotWithEmployee = MonthlyPayrollSnapshot & { employee: Employee };

export function aggregateEmployedIncomeFromSnapshots(input: {
  taxYear: number;
  filedMonths: number[];
  snapshots: SnapshotWithEmployee[];
}): EmployedIncomeAggregation {
  const filedSet = new Set(input.filedMonths);
  const missingMonths = Array.from({ length: 12 }, (_, i) => i + 1).filter(
    (m) => !filedSet.has(m),
  );

  const byEmployee = new Map<
    string,
    EmployedIncomeEmployeeAggregate & { terminatedAt: Date | null }
  >();

  for (const snap of input.snapshots) {
    if (!filedSet.has(snap.month)) continue;

    const existing = byEmployee.get(snap.employeeId);
    if (!existing) {
      byEmployee.set(snap.employeeId, {
        employeeId: snap.employeeId,
        payeeName: snap.employee.name,
        isRepresentative: snap.employee.isRepresentative,
        monthCount: 1,
        grossSalary: snap.grossSalary,
        nonTaxableAmount: snap.nonTaxableAmount,
        taxableSalary: snap.taxableSalary,
        withholdingTax: snap.withholdingTax,
        localTax: snap.localTax,
        terminatedAt: snap.employee.terminatedAt,
        isMidYearResignation: false,
      });
      continue;
    }

    existing.monthCount += 1;
    existing.grossSalary += snap.grossSalary;
    existing.nonTaxableAmount += snap.nonTaxableAmount;
    existing.taxableSalary += snap.taxableSalary;
    existing.withholdingTax += snap.withholdingTax;
    existing.localTax += snap.localTax;
    if (snap.employee.terminatedAt) {
      existing.terminatedAt = snap.employee.terminatedAt;
    }
  }

  const employees = [...byEmployee.values()]
    .map(({ terminatedAt, ...row }) => ({
      ...row,
      isMidYearResignation:
        terminatedAt != null &&
        terminatedAt.getUTCFullYear() === input.taxYear,
    }))
    .sort((a, b) => a.payeeName.localeCompare(b.payeeName, 'ko'));

  const totals = employees.reduce(
    (acc, row) => ({
      employeeCount: acc.employeeCount + 1,
      grossSalary: acc.grossSalary + row.grossSalary,
      nonTaxableAmount: acc.nonTaxableAmount + row.nonTaxableAmount,
      taxableSalary: acc.taxableSalary + row.taxableSalary,
      withholdingTax: acc.withholdingTax + row.withholdingTax,
      localTax: acc.localTax + row.localTax,
    }),
    {
      employeeCount: 0,
      grossSalary: 0,
      nonTaxableAmount: 0,
      taxableSalary: 0,
      withholdingTax: 0,
      localTax: 0,
    },
  );

  return {
    taxYear: input.taxYear,
    filedMonths: [...input.filedMonths].sort((a, b) => a - b),
    missingMonths,
    employees,
    totals,
  };
}
