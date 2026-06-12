import { buildMonthKey } from '../closing/closing-month.util';

export type EmployeeSetupSection = 'ACTIVE' | 'RESIGNED';

/** @db.Date — UTC 연·월 (귀속월 판정) */
export function attributionMonthFromDate(date: Date): {
  year: number;
  month: number;
} {
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
  };
}

/**
 * 3번 setup 표시 구역.
 * - ACTIVE: 현재 신고·급여 대상 (퇴사 처리 중 — 퇴사월 FILED 전 — 포함)
 * - RESIGNED: 퇴사일 귀속월 원천세 FILED 완료 → 조회 전용 섹션
 */
export function resolveEmployeeSetupSection(
  employee: {
    isRepresentative: boolean;
    terminatedAt: Date | null;
  },
  filedMonthKeys: ReadonlySet<string>,
): EmployeeSetupSection {
  if (employee.isRepresentative || !employee.terminatedAt) {
    return 'ACTIVE';
  }

  const { year, month } = attributionMonthFromDate(employee.terminatedAt);
  const monthKey = buildMonthKey(year, month);
  return filedMonthKeys.has(monthKey) ? 'RESIGNED' : 'ACTIVE';
}

export function collectTerminationMonthKeys(
  employees: { terminatedAt: Date | null }[],
): string[] {
  const keys = new Set<string>();
  for (const employee of employees) {
    if (!employee.terminatedAt) continue;
    const { year, month } = attributionMonthFromDate(employee.terminatedAt);
    keys.add(buildMonthKey(year, month));
  }
  return [...keys];
}
