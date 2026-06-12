-- Phase 2: Upload & Parser

CREATE TYPE "UploadType" AS ENUM (
  'CARD_CSV',
  'BANK_CSV',
  'HOMETAX_EXCEL',
  'TAX_INVOICE',
  'CASH_RECEIPT',
  'PAPER_TAX_INVOICE',
  'SIMPLE_RECEIPT'
);

CREATE TYPE "UploadStatus" AS ENUM ('UPLOADING', 'STORED', 'FAILED');

CREATE TYPE "ParserJobStatus" AS ENUM (
  'PENDING',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'DUPLICATE_CANDIDATE'
);

ALTER TYPE "TransactionSourceType" ADD VALUE IF NOT EXISTS 'TAX_INVOICE';

ALTER TABLE "transaction_raw" ADD COLUMN IF NOT EXISTS "raw_payload" JSONB;

CREATE TABLE "uploaded_files" (
  "id" TEXT NOT NULL,
  "corporation_id" TEXT NOT NULL,
  "uploaded_by_user_id" TEXT NOT NULL,
  "source_type" "TransactionSourceType" NOT NULL,
  "upload_type" "UploadType" NOT NULL,
  "storage_path" TEXT NOT NULL,
  "original_file_name" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "file_size" INTEGER NOT NULL,
  "period_key" TEXT,
  "row_count" INTEGER,
  "total_amount" DECIMAL(18,2),
  "upload_status" "UploadStatus" NOT NULL DEFAULT 'UPLOADING',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "uploaded_files_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "parser_jobs" (
  "id" TEXT NOT NULL,
  "uploaded_file_id" TEXT NOT NULL,
  "corporation_id" TEXT NOT NULL,
  "status" "ParserJobStatus" NOT NULL DEFAULT 'PENDING',
  "parsed_rows" INTEGER NOT NULL DEFAULT 0,
  "failed_rows" INTEGER NOT NULL DEFAULT 0,
  "error_details" JSONB,
  "parser_audit" JSONB,
  "duplicate_of_upload_id" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMP(3),
  CONSTRAINT "parser_jobs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "filing_validation_summaries" (
  "id" TEXT NOT NULL,
  "corporation_id" TEXT NOT NULL,
  "uploaded_file_id" TEXT NOT NULL,
  "source_type" "TransactionSourceType" NOT NULL,
  "summary_payload" JSONB NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "filing_validation_summaries_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "filing_validation_summaries_uploaded_file_id_key"
  ON "filing_validation_summaries"("uploaded_file_id");

CREATE INDEX "uploaded_files_corp_source_period_idx"
  ON "uploaded_files"("corporation_id", "source_type", "period_key", "row_count", "total_amount");

CREATE INDEX "uploaded_files_corporation_id_idx" ON "uploaded_files"("corporation_id");
CREATE INDEX "parser_jobs_corporation_id_idx" ON "parser_jobs"("corporation_id");
CREATE INDEX "parser_jobs_uploaded_file_id_idx" ON "parser_jobs"("uploaded_file_id");
CREATE INDEX "filing_validation_summaries_corporation_id_idx"
  ON "filing_validation_summaries"("corporation_id");
CREATE INDEX "transaction_raw_source_file_id_idx" ON "transaction_raw"("source_file_id");

ALTER TABLE "uploaded_files"
  ADD CONSTRAINT "uploaded_files_corporation_id_fkey"
  FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "uploaded_files"
  ADD CONSTRAINT "uploaded_files_uploaded_by_user_id_fkey"
  FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "parser_jobs"
  ADD CONSTRAINT "parser_jobs_uploaded_file_id_fkey"
  FOREIGN KEY ("uploaded_file_id") REFERENCES "uploaded_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "parser_jobs"
  ADD CONSTRAINT "parser_jobs_corporation_id_fkey"
  FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "parser_jobs"
  ADD CONSTRAINT "parser_jobs_duplicate_of_upload_id_fkey"
  FOREIGN KEY ("duplicate_of_upload_id") REFERENCES "uploaded_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "filing_validation_summaries"
  ADD CONSTRAINT "filing_validation_summaries_corporation_id_fkey"
  FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "filing_validation_summaries"
  ADD CONSTRAINT "filing_validation_summaries_uploaded_file_id_fkey"
  FOREIGN KEY ("uploaded_file_id") REFERENCES "uploaded_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "transaction_raw"
  ADD CONSTRAINT "transaction_raw_source_file_id_fkey"
  FOREIGN KEY ("source_file_id") REFERENCES "uploaded_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
