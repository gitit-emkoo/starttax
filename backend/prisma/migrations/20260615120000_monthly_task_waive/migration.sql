-- CreateEnum
CREATE TYPE "MonthlyTaskWaiveKey" AS ENUM ('CARD_SALES_UPLOAD');

-- CreateTable
CREATE TABLE "corporation_monthly_task_waives" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "task_key" "MonthlyTaskWaiveKey" NOT NULL,
    "waived_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "waived_by_user_id" TEXT,

    CONSTRAINT "corporation_monthly_task_waives_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "corporation_monthly_task_waives_corporation_id_year_month_idx" ON "corporation_monthly_task_waives"("corporation_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "corporation_monthly_task_waives_corporation_id_year_month_ta_key" ON "corporation_monthly_task_waives"("corporation_id", "year", "month", "task_key");

-- AddForeignKey
ALTER TABLE "corporation_monthly_task_waives" ADD CONSTRAINT "corporation_monthly_task_waives_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
