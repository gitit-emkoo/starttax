import type { EmployeeRecord } from '@/api/endpoints/employees';

export function partitionSetupEmployees(employees: EmployeeRecord[]) {
  const active: EmployeeRecord[] = [];
  const resigned: EmployeeRecord[] = [];
  for (const employee of employees) {
    if (employee.isActive === false) continue;
    const section = employee.setupSection ?? 'ACTIVE';
    if (section === 'RESIGNED') {
      resigned.push(employee);
    } else {
      active.push(employee);
    }
  }
  return { active, resigned };
}
