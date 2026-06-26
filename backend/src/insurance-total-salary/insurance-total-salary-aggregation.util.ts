import type { Employee, MonthlyPayrollSnapshot } from '@prisma/client';

export type InsuranceTotalSalaryEmployeeRow = {
  employeeId: string;
  payeeName: string;
  isRepresentative: boolean;
  monthCount: number;
  annualGrossSalary: number;
  isTerminated: boolean;
};

export type InsuranceTotalSalaryAggregation = {
  fiscalYear: number;
  filedMonths: number[];
  missingMonths: number[];
  employees: InsuranceTotalSalaryEmployeeRow[];
  dailyWorkerTotal: number;
  under60HourTotal: number;
  totals: {
    employeeCount: number;
    totalSalary: number;
  };
};

type SnapshotWithEmployee = MonthlyPayrollSnapshot & { employee: Employee };

export function isTerminatedForFiscalYear(
  employee: Employee,
  fiscalYear: number,
): boolean {
  if (!employee.terminatedAt) return false;
  const yearEnd = new Date(Date.UTC(fiscalYear, 11, 31, 23, 59, 59, 999));
  return employee.terminatedAt.getTime() <= yearEnd.getTime();
}

export function aggregateInsuranceTotalSalaryFromSnapshots(input: {
  fiscalYear: number;
  filedMonths: number[];
  snapshots: SnapshotWithEmployee[];
}): InsuranceTotalSalaryAggregation {
  const filedSet = new Set(input.filedMonths);
  const missingMonths = Array.from({ length: 12 }, (_, i) => i + 1).filter(
    (m) => !filedSet.has(m),
  );

  const byEmployee = new Map<string, InsuranceTotalSalaryEmployeeRow>();

  for (const snap of input.snapshots) {
    if (!filedSet.has(snap.month)) continue;

    const existing = byEmployee.get(snap.employeeId);
    if (!existing) {
      byEmployee.set(snap.employeeId, {
        employeeId: snap.employeeId,
        payeeName: snap.employee.name,
        isRepresentative: snap.employee.isRepresentative,
        monthCount: 1,
        annualGrossSalary: snap.grossSalary,
        isTerminated: isTerminatedForFiscalYear(
          snap.employee,
          input.fiscalYear,
        ),
      });
      continue;
    }

    existing.monthCount += 1;
    existing.annualGrossSalary += snap.grossSalary;
    existing.isTerminated = isTerminatedForFiscalYear(
      snap.employee,
      input.fiscalYear,
    );
  }

  const employees = [...byEmployee.values()].sort((a, b) =>
    a.payeeName.localeCompare(b.payeeName, 'ko'),
  );

  const totalSalary = employees.reduce(
    (sum, row) => sum + row.annualGrossSalary,
    0,
  );

  return {
    fiscalYear: input.fiscalYear,
    filedMonths: [...input.filedMonths].sort((a, b) => a - b),
    missingMonths,
    employees,
    dailyWorkerTotal: 0,
    under60HourTotal: 0,
    totals: {
      employeeCount: employees.length,
      totalSalary,
    },
  };
}
