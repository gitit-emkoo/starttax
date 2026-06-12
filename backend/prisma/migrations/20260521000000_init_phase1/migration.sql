-- CreateEnum
CREATE TYPE "TransactionStatus" AS ENUM ('RAW', 'NEED_REVIEW', 'USER_CONFIRMED', 'ACCOUNTING_PROCESSING', 'ACCOUNTING_CONFIRMED', 'FILED_CONNECTED', 'CLOSING_CONNECTED');

-- CreateEnum
CREATE TYPE "VatStatus" AS ENUM ('DEDUCTIBLE', 'NON_DEDUCTIBLE', 'EXEMPT', 'ZERO_RATED', 'OUT_OF_SCOPE');

-- CreateEnum
CREATE TYPE "TransactionSourceType" AS ENUM ('HOMETAX_EXCEL', 'CARD_CSV', 'BANK_CSV', 'CASH_RECEIPT', 'MANUAL_INPUT', 'PAPER_TAX_INVOICE', 'SIMPLE_RECEIPT');

-- CreateEnum
CREATE TYPE "ClosingStatus" AS ENUM ('AVAILABLE', 'NEED_DATA_COMPLETION', 'NEED_EXPERT_REVIEW', 'BLOCKED');

-- CreateEnum
CREATE TYPE "PayrollPaymentStatus" AS ENUM ('PAID', 'ACCRUED_UNPAID');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'ADMIN', 'STAFF', 'TAX_ACCOUNTANT');

-- CreateEnum
CREATE TYPE "JournalEntryStatus" AS ENUM ('DRAFT', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "JournalLineSide" AS ENUM ('DEBIT', 'CREDIT');

-- CreateEnum
CREATE TYPE "StateEntityType" AS ENUM ('TRANSACTION_RAW');

-- CreateEnum
CREATE TYPE "SubscriptionPlan" AS ENUM ('REGULAR_ONLY', 'REGULAR_PLUS_CLOSING', 'CLOSING_ADDON');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "auth_user_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "business_number" TEXT,
    "closing_status" "ClosingStatus" NOT NULL DEFAULT 'NEED_DATA_COMPLETION',
    "is_midterm_migration" BOOLEAN NOT NULL DEFAULT false,
    "subscription_plan" "SubscriptionPlan",
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corporations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporate_meta_profiles" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "corporate_registration_number" TEXT,
    "corporation_type" TEXT,
    "main_industry_code" TEXT,
    "business_type" TEXT,
    "business_item" TEXT,
    "fiscal_year_start" DATE,
    "fiscal_year_end" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corporate_meta_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "corporation_members" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'STAFF',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "corporation_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "resident_type" TEXT NOT NULL DEFAULT 'LOCAL',
    "base_salary" INTEGER,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "hired_at" DATE,
    "terminated_at" DATE,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_raw" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "transaction_date" DATE NOT NULL,
    "merchant_name" TEXT NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "vat_amount" DECIMAL(18,2),
    "source_type" "TransactionSourceType" NOT NULL,
    "source_file_id" TEXT,
    "status" "TransactionStatus" NOT NULL DEFAULT 'RAW',
    "account_title" TEXT,
    "vat_status" "VatStatus",
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transaction_raw_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "entry_date" DATE NOT NULL,
    "account_title" TEXT NOT NULL,
    "vat_status" "VatStatus" NOT NULL,
    "status" "JournalEntryStatus" NOT NULL DEFAULT 'DRAFT',
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entry_lines" (
    "id" TEXT NOT NULL,
    "journal_entry_id" TEXT NOT NULL,
    "line_order" INTEGER NOT NULL,
    "account_title" TEXT NOT NULL,
    "side" "JournalLineSide" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_entry_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "state_transition_logs" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "entity_type" "StateEntityType" NOT NULL,
    "entity_id" TEXT NOT NULL,
    "from_status" TEXT NOT NULL,
    "to_status" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "state_transition_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_auth_user_id_key" ON "users"("auth_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "corporate_meta_profiles_corporation_id_key" ON "corporate_meta_profiles"("corporation_id");

-- CreateIndex
CREATE INDEX "corporation_members_corporation_id_idx" ON "corporation_members"("corporation_id");

-- CreateIndex
CREATE UNIQUE INDEX "corporation_members_user_id_corporation_id_key" ON "corporation_members"("user_id", "corporation_id");

-- CreateIndex
CREATE INDEX "employees_corporation_id_idx" ON "employees"("corporation_id");

-- CreateIndex
CREATE INDEX "transaction_raw_corporation_id_status_idx" ON "transaction_raw"("corporation_id", "status");

-- CreateIndex
CREATE INDEX "transaction_raw_corporation_id_transaction_date_idx" ON "transaction_raw"("corporation_id", "transaction_date");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_transaction_id_key" ON "journal_entries"("transaction_id");

-- CreateIndex
CREATE INDEX "journal_entries_corporation_id_idx" ON "journal_entries"("corporation_id");

-- CreateIndex
CREATE INDEX "journal_entry_lines_journal_entry_id_idx" ON "journal_entry_lines"("journal_entry_id");

-- CreateIndex
CREATE INDEX "state_transition_logs_entity_type_entity_id_idx" ON "state_transition_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "state_transition_logs_corporation_id_idx" ON "state_transition_logs"("corporation_id");

-- AddForeignKey
ALTER TABLE "corporate_meta_profiles" ADD CONSTRAINT "corporate_meta_profiles_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporation_members" ADD CONSTRAINT "corporation_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "corporation_members" ADD CONSTRAINT "corporation_members_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_raw" ADD CONSTRAINT "transaction_raw_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transaction_raw"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entry_lines" ADD CONSTRAINT "journal_entry_lines_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "state_transition_logs" ADD CONSTRAINT "state_transition_logs_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "state_transition_logs" ADD CONSTRAINT "state_transition_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
