-- CreateEnum
CREATE TYPE "VatFilingKind" AS ENUM ('PROVISIONAL_H1', 'FINAL_H1', 'PROVISIONAL_H2', 'FINAL_H2');

-- CreateEnum
CREATE TYPE "VatFilingStatus" AS ENUM ('NOT_STARTED', 'REVIEWING', 'READY_TO_FILE', 'FILED');

-- AlterTable
ALTER TABLE "corporate_meta_profiles"
  ADD COLUMN "prior_period_taxable_supply" BIGINT,
  ADD COLUMN "business_opened_at" DATE;

-- CreateTable
CREATE TABLE "vat_filings" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "kind" "VatFilingKind" NOT NULL,
    "tax_year" INTEGER NOT NULL,
    "filing_key" TEXT NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "status" "VatFilingStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "sales_tax_invoice_supply" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "sales_tax_invoice_vat" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "output_vat_total" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "purchase_invoice_vat" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "purchase_card_vat" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "non_deductible_vat" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "input_vat_deductible" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "primary_net_vat" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "provisional_filing_paid_tax" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "provisional_assessment_tax" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "final_payable_vat" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "hometax_payload" JSONB,
    "prepared_at" TIMESTAMPTZ,
    "confirmed_at" TIMESTAMPTZ,
    "filed_at" TIMESTAMPTZ,
    "filed_by_user_id" TEXT,
    "receipt_number" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "vat_filings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "vat_filings_corporation_id_kind_period_start_key" ON "vat_filings"("corporation_id", "kind", "period_start");

-- CreateIndex
CREATE UNIQUE INDEX "vat_filings_corporation_id_filing_key_key" ON "vat_filings"("corporation_id", "filing_key");

-- CreateIndex
CREATE INDEX "vat_filings_corporation_id_tax_year_idx" ON "vat_filings"("corporation_id", "tax_year");

-- AddForeignKey
ALTER TABLE "vat_filings" ADD CONSTRAINT "vat_filings_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
