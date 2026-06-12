-- CreateEnum
CREATE TYPE "ClassificationConfidence" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- AlterEnum
ALTER TYPE "ClassificationRuleType" ADD VALUE 'FALLBACK';

-- DropIndex
DROP INDEX "uploaded_files_corporation_id_idx";

-- AlterTable
ALTER TABLE "classification_audits" ADD COLUMN     "applied_rule_version" TEXT,
ADD COLUMN     "confidence" "ClassificationConfidence",
ADD COLUMN     "normalized_merchant_name" TEXT,
ADD COLUMN     "requires_review" BOOLEAN;

-- RenameIndex
ALTER INDEX "uploaded_files_corp_source_period_idx" RENAME TO "uploaded_files_corporation_id_source_type_period_key_row_co_idx";
