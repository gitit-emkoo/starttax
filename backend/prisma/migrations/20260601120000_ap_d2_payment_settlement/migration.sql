-- CreateEnum
CREATE TYPE "ApPaymentEventStatus" AS ENUM ('CANDIDATE', 'POSTED', 'VOID');

-- CreateEnum
CREATE TYPE "ApSettlementKind" AS ENUM ('AP_PAYMENT', 'PREPAID');

-- AlterEnum
ALTER TYPE "TransactionProcessingKind" ADD VALUE 'AP_PAYMENT_CANDIDATE';
ALTER TYPE "TransactionProcessingKind" ADD VALUE 'PREPAID_CANDIDATE';

-- AlterEnum
ALTER TYPE "JournalEntryKind" ADD VALUE 'AP_SETTLEMENT';

-- AlterTable
ALTER TABLE "journal_entries" ADD COLUMN "ap_payment_event_id" TEXT;

-- CreateTable
CREATE TABLE "ap_payment_events" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "vendor_id" TEXT NOT NULL,
    "bank_transaction_id" TEXT NOT NULL,
    "status" "ApPaymentEventStatus" NOT NULL DEFAULT 'CANDIDATE',
    "settlement_kind" "ApSettlementKind" NOT NULL,
    "payment_date" DATE NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "sub_account_title" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "confirmed_by_user_id" TEXT,
    "posted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ap_payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ap_payment_events_bank_transaction_id_key" ON "ap_payment_events"("bank_transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_ap_payment_event_id_key" ON "journal_entries"("ap_payment_event_id");

-- CreateIndex
CREATE INDEX "ap_payment_events_corporation_id_payment_date_idx" ON "ap_payment_events"("corporation_id", "payment_date");

-- CreateIndex
CREATE INDEX "ap_payment_events_corporation_id_status_idx" ON "ap_payment_events"("corporation_id", "status");

-- CreateIndex
CREATE INDEX "ap_payment_events_vendor_id_idx" ON "ap_payment_events"("vendor_id");

-- AddForeignKey
ALTER TABLE "ap_payment_events" ADD CONSTRAINT "ap_payment_events_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ap_payment_events" ADD CONSTRAINT "ap_payment_events_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ap_payment_events" ADD CONSTRAINT "ap_payment_events_bank_transaction_id_fkey" FOREIGN KEY ("bank_transaction_id") REFERENCES "transaction_raw"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_ap_payment_event_id_fkey" FOREIGN KEY ("ap_payment_event_id") REFERENCES "ap_payment_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
