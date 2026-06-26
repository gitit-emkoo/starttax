-- AlterTable
ALTER TABLE "vat_filings" ADD COLUMN "other_sales_supply" DECIMAL(18,0) NOT NULL DEFAULT 0;
ALTER TABLE "vat_filings" ADD COLUMN "other_sales_vat" DECIMAL(18,0) NOT NULL DEFAULT 0;
