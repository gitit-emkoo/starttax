import { Employee } from '@prisma/client';

export type SetupMissingField =
  | 'BASE_SALARY'
  | 'DEPENDENT_COUNT'
  | 'SETUP_NOT_SAVED';

export type SetupStatus = 'SETUP_REQUIRED' | 'SETUP_DONE';

export function evaluateEmployeeSetupMissing(
  employee: Employee,
): SetupMissingField[] {
  const missing: SetupMissingField[] = [];
  if (employee.baseSalary == null || employee.baseSalary <= 0) {
    missing.push('BASE_SALARY');
  }
  if (employee.dependentFamilyCount < 1) {
    missing.push('DEPENDENT_COUNT');
  }
  if (employee.setupSavedAt == null) {
    missing.push('SETUP_NOT_SAVED');
  }
  return missing;
}

export function evaluateSetupStatus(employees: Employee[]): {
  status: SetupStatus;
  incompleteEmployees: Array<{
    employeeId: string;
    name: string;
    isRepresentative: boolean;
    missing: SetupMissingField[];
  }>;
} {
  const active = employees.filter((e) => e.isActive);
  if (active.length === 0) {
    return {
      status: 'SETUP_REQUIRED',
      incompleteEmployees: [],
    };
  }

  const incompleteEmployees = active
    .map((employee) => ({
      employeeId: employee.id,
      name: employee.name,
      isRepresentative: employee.isRepresentative,
      missing: evaluateEmployeeSetupMissing(employee),
    }))
    .filter((row) => row.missing.length > 0);

  return {
    status:
      incompleteEmployees.length === 0 ? 'SETUP_DONE' : 'SETUP_REQUIRED',
    incompleteEmployees,
  };
}

export function assertSetupDone(employees: Employee[]): void {
  const { status } = evaluateSetupStatus(employees);
  if (status !== 'SETUP_DONE') {
    throw status;
  }
}
