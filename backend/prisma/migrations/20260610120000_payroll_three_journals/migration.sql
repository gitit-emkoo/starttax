-- CreateEnum
CREATE TYPE "PayrollJournalSlot" AS ENUM ('SALARY', 'INSURANCE', 'TAX');

-- AlterEnum
ALTER TYPE "VendorSource" ADD VALUE 'PAYROLL_SYSTEM';
ALTER TYPE "VendorSource" ADD VALUE 'PAYROLL_EMPLOYEE';

-- AlterTable
ALTER TABLE "corporate_meta_profiles" ADD COLUMN "local_tax_sigungu" TEXT;

-- AlterTable
ALTER TABLE "employees" ADD COLUMN "vendor_id" TEXT;

-- AlterTable
ALTER TABLE "ap_payment_events" ADD COLUMN "debit_account_title" TEXT NOT NULL DEFAULT '미지급금';

-- DropIndex
DROP INDEX IF EXISTS "journal_entries_payroll_expense_run_id_key";

-- AlterTable
ALTER TABLE "journal_entries" ADD COLUMN "payroll_journal_slot" "PayrollJournalSlot";

-- 레거시 1장 전표는 SALARY 슬롯으로 표시
UPDATE "journal_entries"
SET "payroll_journal_slot" = 'SALARY'
WHERE "payroll_expense_run_id" IS NOT NULL
  AND "payroll_journal_slot" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_payroll_expense_run_id_payroll_journal_slot_key"
ON "journal_entries"("payroll_expense_run_id", "payroll_journal_slot");

-- CreateIndex
CREATE UNIQUE INDEX "employees_vendor_id_key" ON "employees"("vendor_id");

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_vendor_id_fkey"
FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
