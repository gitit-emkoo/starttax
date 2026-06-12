-- Phase E: 매출 세금계산서·통장 입금(매출채권/선수금)

CREATE TYPE "TaxInvoiceDirection" AS ENUM ('PURCHASE', 'SALES');

CREATE TYPE "ArCollectionEventStatus" AS ENUM ('CANDIDATE', 'POSTED', 'VOID');

CREATE TYPE "ArSettlementKind" AS ENUM ('AR_COLLECTION', 'ADVANCE_RECEIVED');

ALTER TYPE "TransactionProcessingKind" ADD VALUE 'AR_OCCURRENCE';
ALTER TYPE "TransactionProcessingKind" ADD VALUE 'AR_COLLECTION_CANDIDATE';
ALTER TYPE "TransactionProcessingKind" ADD VALUE 'ADVANCE_RECEIVED_CANDIDATE';

ALTER TYPE "JournalEntryKind" ADD VALUE 'AR_SETTLEMENT';

ALTER TABLE "uploaded_files" ADD COLUMN "tax_invoice_direction" "TaxInvoiceDirection";

CREATE TABLE "ar_collection_events" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "vendor_id" TEXT NOT NULL,
    "bank_transaction_id" TEXT NOT NULL,
    "status" "ArCollectionEventStatus" NOT NULL DEFAULT 'CANDIDATE',
    "settlement_kind" "ArSettlementKind" NOT NULL,
    "payment_date" DATE NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "sub_account_title" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "confirmed_by_user_id" TEXT,
    "posted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ar_collection_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ar_collection_events_bank_transaction_id_key" ON "ar_collection_events"("bank_transaction_id");
CREATE INDEX "ar_collection_events_corporation_id_payment_date_idx" ON "ar_collection_events"("corporation_id", "payment_date");
CREATE INDEX "ar_collection_events_corporation_id_status_idx" ON "ar_collection_events"("corporation_id", "status");
CREATE INDEX "ar_collection_events_vendor_id_idx" ON "ar_collection_events"("vendor_id");

ALTER TABLE "ar_collection_events" ADD CONSTRAINT "ar_collection_events_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ar_collection_events" ADD CONSTRAINT "ar_collection_events_vendor_id_fkey" FOREIGN KEY ("vendor_id") REFERENCES "vendors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ar_collection_events" ADD CONSTRAINT "ar_collection_events_bank_transaction_id_fkey" FOREIGN KEY ("bank_transaction_id") REFERENCES "transaction_raw"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "journal_entries" ADD COLUMN "ar_collection_event_id" TEXT;

CREATE UNIQUE INDEX "journal_entries_ar_collection_event_id_key" ON "journal_entries"("ar_collection_event_id");

ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_ar_collection_event_id_fkey" FOREIGN KEY ("ar_collection_event_id") REFERENCES "ar_collection_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
