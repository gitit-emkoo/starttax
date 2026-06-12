-- Phase C-b: billing profile, strict mode, payment card linkage

CREATE TYPE "BillingCycleKind" AS ENUM ('CALENDAR_MONTH', 'MONTH_START_TO_NEXT');
CREATE TYPE "CardSettingSource" AS ENUM ('USER_CONFIRMED', 'ISSUER_PRESET', 'INFERRED_FROM_BANK');
CREATE TYPE "SuggestionConfidence" AS ENUM ('HIGH', 'LOW');

ALTER TABLE "corporate_meta_profiles"
ADD COLUMN "reconciliation_strict_mode" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "corporation_payment_cards"
ADD COLUMN "payment_day_of_month" INTEGER,
ADD COLUMN "billing_cycle_kind" "BillingCycleKind" NOT NULL DEFAULT 'CALENDAR_MONTH',
ADD COLUMN "billing_cycle_start_day" INTEGER,
ADD COLUMN "payable_sub_account_title" TEXT,
ADD COLUMN "payment_day_source" "CardSettingSource",
ADD COLUMN "billing_cycle_source" "CardSettingSource";

ALTER TABLE "payment_events"
ADD COLUMN "payment_card_id" TEXT,
ADD COLUMN "suggestion_snapshot" JSONB,
ADD COLUMN "suggestion_confidence" "SuggestionConfidence";

CREATE INDEX "payment_events_payment_card_id_idx" ON "payment_events"("payment_card_id");

ALTER TABLE "payment_events"
ADD CONSTRAINT "payment_events_payment_card_id_fkey"
FOREIGN KEY ("payment_card_id") REFERENCES "corporation_payment_cards"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "payment_allocations"
ADD COLUMN "payment_card_id" TEXT;

CREATE INDEX "payment_allocations_payment_card_id_idx" ON "payment_allocations"("payment_card_id");

ALTER TABLE "payment_allocations"
ADD CONSTRAINT "payment_allocations_payment_card_id_fkey"
FOREIGN KEY ("payment_card_id") REFERENCES "corporation_payment_cards"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill payable sub-account from issuer name for existing cards
UPDATE "corporation_payment_cards"
SET "payable_sub_account_title" = "issuer_name"
WHERE "payable_sub_account_title" IS NULL;
