-- CreateEnum
CREATE TYPE "InsuranceTotalSalaryFilingStatus" AS ENUM ('NOT_STARTED', 'READY_TO_FILE', 'FILED');

-- CreateTable
CREATE TABLE "insurance_total_salary_filings" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "fiscal_year" INTEGER NOT NULL,
    "filing_year" INTEGER NOT NULL,
    "filing_month" INTEGER NOT NULL,
    "total_salary" INTEGER NOT NULL DEFAULT 0,
    "daily_worker_total" INTEGER NOT NULL DEFAULT 0,
    "under60hour_total" INTEGER NOT NULL DEFAULT 0,
    "employee_count" INTEGER NOT NULL DEFAULT 0,
    "status" "InsuranceTotalSalaryFilingStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "edi_payload" JSONB,
    "prepared_at" TIMESTAMP(3),
    "filed_at" TIMESTAMP(3),
    "filed_by_user_id" TEXT,
    "receipt_number" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "insurance_total_salary_filings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "insurance_total_salary_employee_lines" (
    "id" TEXT NOT NULL,
    "filing_id" TEXT NOT NULL,
    "employee_id" TEXT NOT NULL,
    "payee_name" TEXT NOT NULL,
    "month_count" INTEGER NOT NULL,
    "annual_gross_salary" INTEGER NOT NULL,
    "is_terminated" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "insurance_total_salary_employee_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "insurance_total_salary_filings_corporation_id_filing_year_fi_idx" ON "insurance_total_salary_filings"("corporation_id", "filing_year", "filing_month");

-- CreateIndex
CREATE UNIQUE INDEX "insurance_total_salary_filings_corporation_id_fiscal_year_key" ON "insurance_total_salary_filings"("corporation_id", "fiscal_year");

-- CreateIndex
CREATE INDEX "insurance_total_salary_employee_lines_filing_id_idx" ON "insurance_total_salary_employee_lines"("filing_id");

-- CreateIndex
CREATE UNIQUE INDEX "insurance_total_salary_employee_lines_filing_id_employee_id_key" ON "insurance_total_salary_employee_lines"("filing_id", "employee_id");

-- AddForeignKey
ALTER TABLE "insurance_total_salary_filings" ADD CONSTRAINT "insurance_total_salary_filings_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "insurance_total_salary_employee_lines" ADD CONSTRAINT "insurance_total_salary_employee_lines_filing_id_fkey" FOREIGN KEY ("filing_id") REFERENCES "insurance_total_salary_filings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
