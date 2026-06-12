-- CreateEnum
CREATE TYPE "ClassificationRuleType" AS ENUM ('WHITELIST', 'BLACKLIST', 'GREYLIST');

-- CreateEnum
CREATE TYPE "ReviewQuestionStatus" AS ENUM ('PENDING', 'ANSWERED', 'SKIPPED');

-- CreateEnum
CREATE TYPE "GreyQuestionType" AS ENUM ('MARKET_PURCHASE', 'MEAL_EXPENSE', 'VEHICLE_EXPENSE');

-- CreateEnum
CREATE TYPE "ReviewAnswerValue" AS ENUM ('OFFICE_SUPPLIES', 'OFFICE_EQUIPMENT', 'EMPLOYEE_SNACK', 'CLIENT_GIFT', 'EMPLOYEE_MEAL', 'CLIENT_MEETING', 'LIGHT_COMMERCIAL_VEHICLE', 'GENERAL_PASSENGER_CAR', 'PERSONAL_USE', 'UNKNOWN');

-- AlterTable
ALTER TABLE "transaction_raw" ADD COLUMN "suggested_account_title" TEXT,
ADD COLUMN "suggested_vat_status" "VatStatus";

-- CreateTable
CREATE TABLE "transaction_review_questions" (
    "id" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "question_type" "GreyQuestionType" NOT NULL,
    "prompt_text" TEXT NOT NULL,
    "status" "ReviewQuestionStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "transaction_review_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transaction_review_answers" (
    "id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "answer_value" "ReviewAnswerValue" NOT NULL,
    "actor_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transaction_review_answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "classification_audits" (
    "id" TEXT NOT NULL,
    "transaction_id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "matched_rule_id" TEXT NOT NULL,
    "rule_type" "ClassificationRuleType" NOT NULL,
    "merchant_name" TEXT NOT NULL,
    "source_type" "TransactionSourceType" NOT NULL,
    "suggested_account_title" TEXT,
    "suggested_vat_status" "VatStatus",
    "generated_review_question_id" TEXT,
    "actor_user_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "classification_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transaction_review_questions_transaction_id_idx" ON "transaction_review_questions"("transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "transaction_review_answers_question_id_key" ON "transaction_review_answers"("question_id");

-- CreateIndex
CREATE INDEX "classification_audits_transaction_id_idx" ON "classification_audits"("transaction_id");

-- CreateIndex
CREATE INDEX "classification_audits_corporation_id_idx" ON "classification_audits"("corporation_id");

-- AddForeignKey
ALTER TABLE "transaction_review_questions" ADD CONSTRAINT "transaction_review_questions_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transaction_raw"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_review_answers" ADD CONSTRAINT "transaction_review_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "transaction_review_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classification_audits" ADD CONSTRAINT "classification_audits_transaction_id_fkey" FOREIGN KEY ("transaction_id") REFERENCES "transaction_raw"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "classification_audits" ADD CONSTRAINT "classification_audits_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
