import { evaluateEmployeeSetupMissing, evaluateSetupStatus } from './payroll-setup.util';
import { Employee } from '@prisma/client';

describe('payroll-setup.util', () => {
  const baseEmployee = {
    id: 'e1',
    corporationId: 'c1',
    name: '대표',
    residentType: 'LOCAL',
    isRepresentative: true,
    baseSalary: 3_000_000,
    defaultNonTaxableMeal: 0,
    dependentFamilyCount: 1,
    childrenUnder20Count: 0,
    insuranceApplied: false,
    insuranceEnrolled: 'NONE' as Employee['insuranceEnrolled'],
    setupSavedAt: new Date('2026-01-01'),
    isActive: true,
    hiredAt: null,
    terminatedAt: null,
    vendorId: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  } satisfies Employee;

  it('SETUP_DONE when all gates pass', () => {
    const result = evaluateSetupStatus([baseEmployee]);
    expect(result.status).toBe('SETUP_DONE');
    expect(result.incompleteEmployees).toHaveLength(0);
  });

  it('SETUP_REQUIRED when setupSavedAt is null', () => {
    const result = evaluateSetupStatus([
      { ...baseEmployee, setupSavedAt: null },
    ]);
    expect(result.status).toBe('SETUP_REQUIRED');
    expect(result.incompleteEmployees[0]?.missing).toContain('SETUP_NOT_SAVED');
  });

  it('SETUP_REQUIRED when baseSalary missing', () => {
    expect(evaluateEmployeeSetupMissing({ ...baseEmployee, baseSalary: null })).toContain(
      'BASE_SALARY',
    );
  });
});
