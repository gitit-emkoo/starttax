-- CreateEnum
CREATE TYPE "FallbackTier" AS ENUM ('MATCHED', 'CATEGORY_INFERRED', 'AMOUNT_INFERRED', 'TIME_INFERRED', 'RULE_COMBINED', 'OUT_OF_SCOPE_MATCHED', 'UNKNOWN_OUT_OF_SCOPE', 'MISC_LAST_RESORT');

-- AlterEnum
ALTER TYPE "ClassificationRuleType" ADD VALUE 'DEFENSE';

-- AlterTable
ALTER TABLE "classification_audits" ADD COLUMN     "fallback_tier" "FallbackTier",
ADD COLUMN     "matched_keywords" JSONB,
ADD COLUMN     "review_reason" TEXT,
ADD COLUMN     "suggested_sub_account_title" TEXT;

-- AlterTable
ALTER TABLE "transaction_raw" ADD COLUMN     "sub_account_title" TEXT,
ADD COLUMN     "suggested_sub_account_title" TEXT;
