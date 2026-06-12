-- Phase C-a: 카드값 납부 Reconciliation

CREATE TYPE "MonthReconciliationStatus" AS ENUM ('OK', 'ATTENTION', 'BLOCKED');
CREATE TYPE "TransactionProcessingKind" AS ENUM ('EXPENSE_OCCURRENCE', 'BANK_SETTLEMENT_CANDIDATE');
CREATE TYPE "JournalEntryKind" AS ENUM ('OCCURRENCE', 'CARD_SETTLEMENT');
CREATE TYPE "PaymentEventKind" AS ENUM ('CARD_SETTLEMENT');
CREATE TYPE "PaymentEventStatus" AS ENUM ('CANDIDATE', 'CONFIRMED', 'POSTED', 'VOID');
CREATE TYPE "AllocationAttributionType" AS ENUM ('CALENDAR_MONTH', 'TRANSACTION', 'BILLING_PERIOD');

ALTER TABLE "transaction_raw"
ADD COLUMN "processing_kind" "TransactionProcessingKind" NOT NULL DEFAULT 'EXPENSE_OCCURRENCE';

CREATE INDEX "transaction_raw_corporation_id_processing_kind_idx"
ON "transaction_raw"("corporation_id", "processing_kind");

ALTER TABLE "corporation_month_closings"
ADD COLUMN "reconciliation_status" "MonthReconciliationStatus",
ADD COLUMN "reconciliation_snapshot" JSONB;

CREATE TABLE "payment_events" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "kind" "PaymentEventKind" NOT NULL,
    "status" "PaymentEventStatus" NOT NULL DEFAULT 'CANDIDATE',
    "bank_transaction_id" TEXT NOT NULL,
    "payment_date" DATE NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "card_issuer_key" TEXT,
    "sub_account_title" TEXT,
    "memo" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "confirmed_by_user_id" TEXT,
    "posted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "payment_events_bank_transaction_id_key" ON "payment_events"("bank_transaction_id");
CREATE INDEX "payment_events_corporation_id_payment_date_idx" ON "payment_events"("corporation_id", "payment_date");
CREATE INDEX "payment_events_corporation_id_status_idx" ON "payment_events"("corporation_id", "status");

ALTER TABLE "payment_events"
ADD CONSTRAINT "payment_events_corporation_id_fkey"
FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payment_events"
ADD CONSTRAINT "payment_events_bank_transaction_id_fkey"
FOREIGN KEY ("bank_transaction_id") REFERENCES "transaction_raw"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "payment_allocations" (
    "id" TEXT NOT NULL,
    "payment_event_id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "attribution_type" "AllocationAttributionType" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "year" INTEGER,
    "month" INTEGER,
    "transaction_id" TEXT,
    "billing_period_key" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "payment_allocations_payment_event_id_idx" ON "payment_allocations"("payment_event_id");
CREATE INDEX "payment_allocations_corporation_id_year_month_idx" ON "payment_allocations"("corporation_id", "year", "month");

ALTER TABLE "payment_allocations"
ADD CONSTRAINT "payment_allocations_payment_event_id_fkey"
FOREIGN KEY ("payment_event_id") REFERENCES "payment_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payment_allocations"
ADD CONSTRAINT "payment_allocations_corporation_id_fkey"
FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "payment_allocations"
ADD CONSTRAINT "payment_allocations_transaction_id_fkey"
FOREIGN KEY ("transaction_id") REFERENCES "transaction_raw"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "journal_entries"
ADD COLUMN "payment_event_id" TEXT,
ADD COLUMN "entry_kind" "JournalEntryKind" NOT NULL DEFAULT 'OCCURRENCE',
ALTER COLUMN "transaction_id" DROP NOT NULL,
ALTER COLUMN "vat_status" DROP NOT NULL;

CREATE UNIQUE INDEX "journal_entries_payment_event_id_key" ON "journal_entries"("payment_event_id");
CREATE INDEX "journal_entries_corporation_id_entry_kind_idx" ON "journal_entries"("corporation_id", "entry_kind");

ALTER TABLE "journal_entries"
ADD CONSTRAINT "journal_entries_payment_event_id_fkey"
FOREIGN KEY ("payment_event_id") REFERENCES "payment_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
