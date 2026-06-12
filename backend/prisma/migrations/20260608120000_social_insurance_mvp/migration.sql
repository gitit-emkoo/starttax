-- CreateEnum
CREATE TYPE "InsuranceEnrolled" AS ENUM ('NONE', 'REPRESENTATIVE', 'EMPLOYEE');

-- AlterTable
ALTER TABLE "corporations" ADD COLUMN "workers_comp_rate" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "employees" ADD COLUMN "insurance_enrolled" "InsuranceEnrolled" NOT NULL DEFAULT 'NONE';

UPDATE "employees"
SET "insurance_enrolled" = 'REPRESENTATIVE'
WHERE "insurance_applied" = true AND "is_representative" = true;

UPDATE "employees"
SET "insurance_enrolled" = 'EMPLOYEE'
WHERE "insurance_applied" = true AND "is_representative" = false;

-- AlterTable
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "insurance_base_salary" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "national_pension_employee" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "health_insurance_employee" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "long_term_care_employee" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "employment_insurance_employee" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "insurance_employee_total" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "national_pension_employer" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "health_insurance_employer" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "long_term_care_employer" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "employment_insurance_employer" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "workers_comp_employer" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "insurance_employer_total" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "net_pay" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "insurance_rate_version" TEXT NOT NULL DEFAULT '';
ALTER TABLE "monthly_payroll_snapshots" ADD COLUMN "is_insurance_overridden" BOOLEAN NOT NULL DEFAULT false;
