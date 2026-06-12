-- CreateEnum
CREATE TYPE "MonthClosingReadinessStatus" AS ENUM ('CLOSABLE', 'NEED_ACTION', 'BLOCKED');

-- CreateTable
CREATE TABLE "corporation_month_closings" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "month_key" TEXT NOT NULL,
    "readiness_status" "MonthClosingReadinessStatus" NOT NULL,
    "blocked_reasons" JSONB,
    "summary_snapshot" JSONB,
    "evaluated_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "corporation_month_closings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "closing_audits" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "month_key" TEXT NOT NULL,
    "readiness_status" "MonthClosingReadinessStatus",
    "previous_readiness_status" "MonthClosingReadinessStatus",
    "triggered_rule" TEXT NOT NULL,
    "triggered_entity_type" TEXT,
    "triggered_entity_id" TEXT,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),
    "resolver_user_id" TEXT,
    "description" TEXT,
    "metadata" JSONB,

    CONSTRAINT "closing_audits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "corporation_month_closings_corporation_id_month_key_idx" ON "corporation_month_closings"("corporation_id", "month_key");

-- CreateIndex
CREATE UNIQUE INDEX "corporation_month_closings_corporation_id_year_month_key" ON "corporation_month_closings"("corporation_id", "year", "month");

-- CreateIndex
CREATE INDEX "closing_audits_corporation_id_month_key_idx" ON "closing_audits"("corporation_id", "month_key");

-- CreateIndex
CREATE INDEX "closing_audits_corporation_id_detected_at_idx" ON "closing_audits"("corporation_id", "detected_at");

-- AddForeignKey
ALTER TABLE "corporation_month_closings" ADD CONSTRAINT "corporation_month_closings_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "closing_audits" ADD CONSTRAINT "closing_audits_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
