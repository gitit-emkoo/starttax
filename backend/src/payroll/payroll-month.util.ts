import { buildMonthKey, parseMonthRange } from '../closing/closing-month.util';

export { buildMonthKey };

export function parsePayrollMonth(year: number, month: number) {
  return parseMonthRange(year, month);
}

/** 귀속월에 급여 대상인 직원 (퇴사월 포함) */
export function isEmployeeActiveInMonth(
  employee: {
    isActive: boolean;
    hiredAt: Date | null;
    terminatedAt: Date | null;
  },
  year: number,
  month: number,
): boolean {
  const { start, endExclusive } = parseMonthRange(year, month);

  if (employee.hiredAt && employee.hiredAt >= endExclusive) {
    return false;
  }
  if (employee.terminatedAt && employee.terminatedAt < start) {
    return false;
  }

  if (
    employee.terminatedAt &&
    employee.terminatedAt >= start &&
    employee.terminatedAt < endExclusive
  ) {
    return true;
  }

  return employee.isActive;
}

/** 귀속월에 퇴사한 직원 (A02 대상) */
export function isEmployeeResignedInMonth(
  employee: { terminatedAt: Date | null },
  year: number,
  month: number,
): boolean {
  if (!employee.terminatedAt) return false;
  const { start, endExclusive } = parseMonthRange(year, month);
  return (
    employee.terminatedAt >= start && employee.terminatedAt < endExclusive
  );
}
