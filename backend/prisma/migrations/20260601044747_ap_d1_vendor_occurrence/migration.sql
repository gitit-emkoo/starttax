-- CreateEnum
CREATE TYPE "VendorSource" AS ENUM ('HOMETAX_EXCEL', 'TAX_INVOICE', 'MANUAL_REVIEW');

-- AlterEnum
ALTER TYPE "TransactionProcessingKind" ADD VALUE 'AP_OCCURRENCE';

-- DropIndex
DROP INDEX "uploaded_files_corporation_bank_account_id_idx";

-- DropIndex
DROP INDEX "uploaded_files_corporation_payment_card_id_idx";

-- AlterTable
ALTER TABLE "transaction_raw" ADD COLUMN     "vendor_id" TEXT;

-- CreateTable
CREATE TABLE "vendors" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "business_number" TEXT NOT NULL,
    "trade_name" TEXT NOT NULL,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "source" "VendorSource" NOT NULL,
    "last_matched_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "vendors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vendors_corporation_id_trade_name_idx" ON "vendors"("corporation_id", "trade_name");

-- CreateIndex
CREATE UNIQUE INDEX "vendors_corporation_id_business_number_key" ON "vendors"("corporation_id", "business_number");

-- CreateIndex
CREATE INDEX "transaction_raw_corporation_id_vendor_id_idx" ON "transaction_raw"("corporation_id", "vendor_id");

-- AddForeignKey
ALTER TABLE "vendors" ADD CONSTRAINT "vendors_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_raw" ADD CONSTRAINT "transaction_raw_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "corporation_bank_accounts_corporation_id_bank_name_account_last" RENAME TO "corporation_bank_accounts_corporation_id_bank_name_account__key";

-- RenameIndex
ALTER INDEX "corporation_payment_cards_corporation_id_card_type_is_active_id" RENAME TO "corporation_payment_cards_corporation_id_card_type_is_activ_idx";

-- RenameIndex
ALTER INDEX "corporation_payment_cards_corporation_id_issuer_key_card_number" RENAME TO "corporation_payment_cards_corporation_id_issuer_key_card_nu_key";
