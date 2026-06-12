-- AlterEnum
ALTER TYPE "WithholdingTaxFilingStatus" ADD VALUE 'FILED';

-- AlterTable
ALTER TABLE "withholding_tax_filings"
  ADD COLUMN "filed_at" TIMESTAMPTZ,
  ADD COLUMN "filed_by_user_id" TEXT;
