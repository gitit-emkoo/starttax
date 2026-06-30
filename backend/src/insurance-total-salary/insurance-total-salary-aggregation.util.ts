import type { Employee, MonthlyPayrollSnapshot } from '@prisma/client';

export type InsuranceTotalSalaryEmployeeRow = {
  employeeId: string;
  payeeName: string;
  isRepresentative: boolean;
  monthCount: number;
  annualGrossSalary: number;
  isTerminated: boolean;
  hiredAt: Date | null;
  terminatedAt: Date | null;
  /** 귀속연도 중 퇴사 — EDI 전보일 안내용 */
  isMidYearResignation: boolean;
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

  const byEmployee = new Map<
    string,
    InsuranceTotalSalaryEmployeeRow & { terminatedAtRaw: Date | null }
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
        annualGrossSalary: snap.grossSalary,
        isTerminated: isTerminatedForFiscalYear(
          snap.employee,
          input.fiscalYear,
        ),
        hiredAt: snap.employee.hiredAt,
        terminatedAt: snap.employee.terminatedAt,
        terminatedAtRaw: snap.employee.terminatedAt,
        isMidYearResignation: false,
      });
      continue;
    }

    existing.monthCount += 1;
    existing.annualGrossSalary += snap.grossSalary;
    existing.isTerminated = isTerminatedForFiscalYear(
      snap.employee,
      input.fiscalYear,
    );
    if (snap.employee.terminatedAt) {
      existing.terminatedAt = snap.employee.terminatedAt;
      existing.terminatedAtRaw = snap.employee.terminatedAt;
    }
    if (snap.employee.hiredAt && !existing.hiredAt) {
      existing.hiredAt = snap.employee.hiredAt;
    }
  }

  const employees = [...byEmployee.values()]
    .map(({ terminatedAtRaw, ...row }) => ({
      ...row,
      isMidYearResignation:
        terminatedAtRaw != null &&
        terminatedAtRaw.getUTCFullYear() === input.fiscalYear,
    }))
    .sort((a, b) => a.payeeName.localeCompare(b.payeeName, 'ko'));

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
