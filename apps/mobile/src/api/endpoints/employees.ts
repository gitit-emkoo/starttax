import { apiRequest } from '../client';

export type EmployeeSetupSection = 'ACTIVE' | 'RESIGNED';

export type EmployeeRecord = {
  id: string;
  name: string;
  isRepresentative: boolean;
  baseSalary: number | null;
  defaultNonTaxableMeal: number;
  dependentFamilyCount: number;
  childrenUnder20Count: number;
  insuranceApplied: boolean;
  isActive: boolean;
  terminatedAt: string | null;
  setupSection: EmployeeSetupSection;
};

export function getEmployees(): Promise<EmployeeRecord[]> {
  return apiRequest<EmployeeRecord[]>('/employees');
}

export function postEmployee(input: {
  name: string;
  salary?: number;
  defaultNonTaxableMeal?: number;
  dependentFamilyCount?: number;
  childrenUnder20Count?: number;
  insuranceApplied?: boolean;
}): Promise<EmployeeRecord> {
  return apiRequest<EmployeeRecord>('/employees', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function patchEmployee(
  id: string,
  input: Partial<{
    name: string;
    baseSalary: number;
    defaultNonTaxableMeal: number;
    dependentFamilyCount: number;
    childrenUnder20Count: number;
    insuranceApplied: boolean;
    isActive: boolean;
    terminatedAt?: string | null;
  }>,
): Promise<EmployeeRecord> {
  return apiRequest<EmployeeRecord>(`/employees/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}
