-- docs/23 payroll withholding MVP

DO $$ BEGIN
  CREATE TYPE "PayrollPaymentStatus" AS ENUM ('PAID', 'ACCRUED_UNPAID');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "WithholdingTaxFilingStatus" AS ENUM ('DRAFT', 'READY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "employees" ADD COLUMN "is_representative" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "employees" ADD COLUMN "default_non_taxable_meal" INTEGER NOT NULL DEFAULT 200000;
ALTER TABLE "employees" ADD COLUMN "dependent_family_count" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "employees" ADD COLUMN "children_under_20_count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "employees" ADD COLUMN "insurance_applied" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "employees_corporation_id_is_representative_idx" ON "employees"("corporation_id", "is_representative");

CREATE TABLE "monthly_payroll_snapshots" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "month_key" TEXT NOT NULL,
    "gross_salary" INTEGER NOT NULL,
    "non_taxable_amount" INTEGER NOT NULL DEFAULT 0,
    "taxable_salary" INTEGER NOT NULL,
    "withholding_tax" INTEGER NOT NULL,
    "local_tax" INTEGER NOT NULL,
    "is_tax_overridden" BOOLEAN NOT NULL DEFAULT false,
    "tax_table_version" TEXT NOT NULL,
    "payment_status" "PayrollPaymentStatus" NOT NULL,
    "payment_date" DATE,
    "confirmed" BOOLEAN NOT NULL DEFAULT false,
    "confirmed_at" TIMESTAMP(3),
    "confirmed_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "monthly_payroll_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "withholding_tax_filings" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "month_key" TEXT NOT NULL,
    "employee_count" INTEGER NOT NULL,
    "total_gross" INTEGER NOT NULL,
    "total_non_taxable" INTEGER NOT NULL,
    "total_taxable" INTEGER NOT NULL,
    "withholding_tax" INTEGER NOT NULL,
    "local_tax" INTEGER NOT NULL,
    "total_payment" INTEGER NOT NULL,
    "tax_table_version" TEXT NOT NULL,
    "status" "WithholdingTaxFilingStatus" NOT NULL DEFAULT 'DRAFT',
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "withholding_tax_filings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "monthly_payroll_snapshots_corporation_id_employee_id_year_month_key" ON "monthly_payroll_snapshots"("corporation_id", "employee_id", "year", "month");
CREATE INDEX "monthly_payroll_snapshots_corporation_id_year_month_idx" ON "monthly_payroll_snapshots"("corporation_id", "year", "month");

CREATE UNIQUE INDEX "withholding_tax_filings_corporation_id_year_month_key" ON "withholding_tax_filings"("corporation_id", "year", "month");
CREATE INDEX "withholding_tax_filings_corporation_id_month_key_idx" ON "withholding_tax_filings"("corporation_id", "month_key");

ALTER TABLE "monthly_payroll_snapshots" ADD CONSTRAINT "monthly_payroll_snapshots_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "monthly_payroll_snapshots" ADD CONSTRAINT "monthly_payroll_snapshots_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "withholding_tax_filings" ADD CONSTRAINT "withholding_tax_filings_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
