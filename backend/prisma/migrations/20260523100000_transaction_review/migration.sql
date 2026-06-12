-- Phase 2.2: Transaction review (memo, attachment, edit log)

CREATE TYPE "TransactionAttachmentType" AS ENUM ('RECEIPT', 'OTHER');

CREATE TABLE "transaction_memos" (
  "id" TEXT NOT NULL,
  "transaction_id" TEXT NOT NULL,
  "corporation_id" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "created_by_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "transaction_memos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "transaction_attachments" (
  "id" TEXT NOT NULL,
  "transaction_id" TEXT NOT NULL,
  "corporation_id" TEXT NOT NULL,
  "storage_path" TEXT NOT NULL,
  "original_file_name" TEXT NOT NULL,
  "mime_type" TEXT NOT NULL,
  "file_size" INTEGER NOT NULL,
  "attachment_type" "TransactionAttachmentType" NOT NULL DEFAULT 'OTHER',
  "metadata" JSONB,
  "uploaded_by_user_id" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "transaction_attachments_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "transaction_review_edit_logs" (
  "id" TEXT NOT NULL,
  "transaction_id" TEXT NOT NULL,
  "corporation_id" TEXT NOT NULL,
  "actor_user_id" TEXT NOT NULL,
  "field" TEXT NOT NULL,
  "previous_value" JSONB,
  "new_value" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "transaction_review_edit_logs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "transaction_memos_transaction_id_idx" ON "transaction_memos"("transaction_id");
CREATE INDEX "transaction_attachments_transaction_id_idx" ON "transaction_attachments"("transaction_id");
CREATE INDEX "transaction_review_edit_logs_transaction_id_idx" ON "transaction_review_edit_logs"("transaction_id");
CREATE INDEX "transaction_review_edit_logs_corporation_id_idx" ON "transaction_review_edit_logs"("corporation_id");

ALTER TABLE "transaction_memos"
  ADD CONSTRAINT "transaction_memos_transaction_id_fkey"
  FOREIGN KEY ("transaction_id") REFERENCES "transaction_raw"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transaction_memos"
  ADD CONSTRAINT "transaction_memos_corporation_id_fkey"
  FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transaction_memos"
  ADD CONSTRAINT "transaction_memos_created_by_user_id_fkey"
  FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "transaction_attachments"
  ADD CONSTRAINT "transaction_attachments_transaction_id_fkey"
  FOREIGN KEY ("transaction_id") REFERENCES "transaction_raw"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transaction_attachments"
  ADD CONSTRAINT "transaction_attachments_corporation_id_fkey"
  FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transaction_attachments"
  ADD CONSTRAINT "transaction_attachments_uploaded_by_user_id_fkey"
  FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "transaction_review_edit_logs"
  ADD CONSTRAINT "transaction_review_edit_logs_transaction_id_fkey"
  FOREIGN KEY ("transaction_id") REFERENCES "transaction_raw"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transaction_review_edit_logs"
  ADD CONSTRAINT "transaction_review_edit_logs_corporation_id_fkey"
  FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "transaction_review_edit_logs"
  ADD CONSTRAINT "transaction_review_edit_logs_actor_user_id_fkey"
  FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
