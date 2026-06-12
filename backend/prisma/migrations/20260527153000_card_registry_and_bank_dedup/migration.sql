-- Card registry for CHECK/CREDIT split + bank dedup routing

ALTER TYPE "TransactionProcessingKind"
ADD VALUE IF NOT EXISTS 'BANK_DUPLICATE_IGNORED';

CREATE TYPE "CorporationCardType" AS ENUM ('CREDIT', 'CHECK');

CREATE TABLE "corporation_bank_accounts" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "bank_name" TEXT NOT NULL,
    "account_last4" TEXT NOT NULL,
    "display_name" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "corporation_bank_accounts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "corporation_bank_accounts_corporation_id_bank_name_account_last4_key"
ON "corporation_bank_accounts"("corporation_id", "bank_name", "account_last4");
CREATE INDEX "corporation_bank_accounts_corporation_id_is_active_idx"
ON "corporation_bank_accounts"("corporation_id", "is_active");

ALTER TABLE "corporation_bank_accounts"
ADD CONSTRAINT "corporation_bank_accounts_corporation_id_fkey"
FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "corporation_payment_cards" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "card_type" "CorporationCardType" NOT NULL,
    "issuer_name" TEXT NOT NULL,
    "issuer_key" TEXT NOT NULL,
    "card_number_last4" TEXT NOT NULL,
    "linked_bank_account_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "corporation_payment_cards_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "corporation_payment_cards_corporation_id_issuer_key_card_number_last4_key"
ON "corporation_payment_cards"("corporation_id", "issuer_key", "card_number_last4");
CREATE INDEX "corporation_payment_cards_corporation_id_card_type_is_active_idx"
ON "corporation_payment_cards"("corporation_id", "card_type", "is_active");
CREATE INDEX "corporation_payment_cards_corporation_id_issuer_key_idx"
ON "corporation_payment_cards"("corporation_id", "issuer_key");

ALTER TABLE "corporation_payment_cards"
ADD CONSTRAINT "corporation_payment_cards_corporation_id_fkey"
FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "corporation_payment_cards"
ADD CONSTRAINT "corporation_payment_cards_linked_bank_account_id_fkey"
FOREIGN KEY ("linked_bank_account_id") REFERENCES "corporation_bank_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
