-- BANK_CSV 업로드 시 선택한 법인 통장 연결

ALTER TABLE "uploaded_files"
ADD COLUMN "corporation_bank_account_id" TEXT;

CREATE INDEX "uploaded_files_corporation_bank_account_id_idx"
ON "uploaded_files"("corporation_bank_account_id");

ALTER TABLE "uploaded_files"
ADD CONSTRAINT "uploaded_files_corporation_bank_account_id_fkey"
FOREIGN KEY ("corporation_bank_account_id")
REFERENCES "corporation_bank_accounts"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;
