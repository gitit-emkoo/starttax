-- docs/23, docs/24 — Phase 1: setupSavedAt + defaultNonTaxableMeal default 0

ALTER TABLE "employees" ADD COLUMN "setup_saved_at" TIMESTAMPTZ;

ALTER TABLE "employees" ALTER COLUMN "default_non_taxable_meal" SET DEFAULT 0;

-- 기존 테스트·마이그레이션 default 200000: 사용자 미저장 행만 0으로 정리
UPDATE "employees"
SET "default_non_taxable_meal" = 0
WHERE "default_non_taxable_meal" = 200000
  AND "setup_saved_at" IS NULL;
