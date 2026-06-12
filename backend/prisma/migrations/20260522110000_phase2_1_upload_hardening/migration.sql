-- Phase 2.1: Upload hardening

CREATE TYPE "DuplicateResolution" AS ENUM (
  'KEEP_EXISTING',
  'REPLACE_WITH_NEW',
  'KEEP_BOTH'
);

ALTER TYPE "ParserJobStatus" ADD VALUE IF NOT EXISTS 'COMPLETED_WITH_ERRORS';

-- UploadStatus migration
ALTER TYPE "UploadStatus" RENAME TO "UploadStatus_old";

CREATE TYPE "UploadStatus" AS ENUM (
  'UPLOADED',
  'PARSING',
  'COMPLETED',
  'FAILED',
  'DUPLICATE_CANDIDATE',
  'REPLACED',
  'ARCHIVED'
);

ALTER TABLE "uploaded_files"
  ALTER COLUMN "upload_status" DROP DEFAULT;

ALTER TABLE "uploaded_files"
  ALTER COLUMN "upload_status" TYPE "UploadStatus" USING (
    CASE "upload_status"::text
      WHEN 'UPLOADING' THEN 'UPLOADED'::"UploadStatus"
      WHEN 'STORED' THEN 'UPLOADED'::"UploadStatus"
      WHEN 'FAILED' THEN 'FAILED'::"UploadStatus"
      ELSE 'UPLOADED'::"UploadStatus"
    END
  );

ALTER TABLE "uploaded_files"
  ALTER COLUMN "upload_status" SET DEFAULT 'UPLOADED'::"UploadStatus";

DROP TYPE "UploadStatus_old";

ALTER TABLE "uploaded_files"
  ADD COLUMN IF NOT EXISTS "duplicate_resolution" "DuplicateResolution",
  ADD COLUMN IF NOT EXISTS "duplicate_resolved_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "replaced_by_upload_id" TEXT,
  ADD COLUMN IF NOT EXISTS "force_skip_duplicate" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "parser_jobs"
  ADD COLUMN IF NOT EXISTS "attempt_number" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "previous_attempts" JSONB,
  ADD COLUMN IF NOT EXISTS "retry_requested_at" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "parser_failed_rows" (
  "id" TEXT NOT NULL,
  "parser_job_id" TEXT NOT NULL,
  "corporation_id" TEXT NOT NULL,
  "row_number" INTEGER NOT NULL,
  "raw_payload" JSONB,
  "error_code" TEXT NOT NULL,
  "error_message" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "parser_failed_rows_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "parser_failed_rows_parser_job_id_idx"
  ON "parser_failed_rows"("parser_job_id");

ALTER TABLE "parser_failed_rows"
  ADD CONSTRAINT "parser_failed_rows_parser_job_id_fkey"
  FOREIGN KEY ("parser_job_id") REFERENCES "parser_jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "parser_failed_rows"
  ADD CONSTRAINT "parser_failed_rows_corporation_id_fkey"
  FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "uploaded_files"
  ADD CONSTRAINT "uploaded_files_replaced_by_upload_id_fkey"
  FOREIGN KEY ("replaced_by_upload_id") REFERENCES "uploaded_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
