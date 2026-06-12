-- CreateEnum
CREATE TYPE "PayrollExpenseRunStatus" AS ENUM ('DRAFT', 'CONFIRMED');

-- AlterEnum
ALTER TYPE "JournalEntryKind" ADD VALUE 'PAYROLL_OCCURRENCE';

-- CreateTable
CREATE TABLE "payroll_expense_runs" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "month_key" TEXT NOT NULL,
    "withholding_tax_filing_id" TEXT NOT NULL,
    "status" "PayrollExpenseRunStatus" NOT NULL DEFAULT 'DRAFT',
    "confirmed_at" TIMESTAMP(3),
    "confirmed_by_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payroll_expense_runs_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "journal_entries" ADD COLUMN "payroll_expense_run_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "payroll_expense_runs_withholding_tax_filing_id_key" ON "payroll_expense_runs"("withholding_tax_filing_id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_expense_runs_corporation_id_year_month_key" ON "payroll_expense_runs"("corporation_id", "year", "month");

-- CreateIndex
CREATE INDEX "payroll_expense_runs_corporation_id_month_key_idx" ON "payroll_expense_runs"("corporation_id", "month_key");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_payroll_expense_run_id_key" ON "journal_entries"("payroll_expense_run_id");

-- AddForeignKey
ALTER TABLE "payroll_expense_runs" ADD CONSTRAINT "payroll_expense_runs_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_expense_runs" ADD CONSTRAINT "payroll_expense_runs_withholding_tax_filing_id_fkey" FOREIGN KEY ("withholding_tax_filing_id") REFERENCES "withholding_tax_filings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_payroll_expense_run_id_fkey" FOREIGN KEY ("payroll_expense_run_id") REFERENCES "payroll_expense_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
