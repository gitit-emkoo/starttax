import { Employee, InsuranceEnrolled } from '@prisma/client';

/** Employee.insuranceEnrolled 우선, 없으면 legacy insuranceApplied + isRepresentative */
export function resolveInsuranceEnrolled(employee: {
  insuranceEnrolled: InsuranceEnrolled;
  insuranceApplied: boolean;
  isRepresentative: boolean;
}): InsuranceEnrolled {
  if (employee.insuranceEnrolled !== InsuranceEnrolled.NONE) {
    return employee.insuranceEnrolled;
  }
  if (!employee.insuranceApplied) {
    return InsuranceEnrolled.NONE;
  }
  return employee.isRepresentative
    ? InsuranceEnrolled.REPRESENTATIVE
    : InsuranceEnrolled.EMPLOYEE;
}

export function defaultInsuranceEnrolledForCreate(input: {
  isRepresentative: boolean;
  insuranceApplied?: boolean;
}): InsuranceEnrolled {
  if (input.insuranceApplied === false) {
    return InsuranceEnrolled.NONE;
  }
  return input.isRepresentative
    ? InsuranceEnrolled.REPRESENTATIVE
    : InsuranceEnrolled.EMPLOYEE;
}
