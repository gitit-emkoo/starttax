-- CARD_CSV 업로드 시 선택한 법인카드 연결 (카드사별 카드미지급금 보조)

ALTER TABLE "uploaded_files"
ADD COLUMN "corporation_payment_card_id" TEXT;

CREATE INDEX "uploaded_files_corporation_payment_card_id_idx"
ON "uploaded_files"("corporation_payment_card_id");

ALTER TABLE "uploaded_files"
ADD CONSTRAINT "uploaded_files_corporation_payment_card_id_fkey"
FOREIGN KEY ("corporation_payment_card_id")
REFERENCES "corporation_payment_cards"("id")
ON DELETE SET NULL
ON UPDATE CASCADE;
