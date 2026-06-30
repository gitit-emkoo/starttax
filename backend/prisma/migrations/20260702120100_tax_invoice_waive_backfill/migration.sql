-- Legacy single waive → both legs (runs after enum values are committed).
INSERT INTO "corporation_monthly_task_waives" (
  "id",
  "corporation_id",
  "year",
  "month",
  "task_key",
  "waived_at",
  "waived_by_user_id"
)
SELECT
  w."id" || '-ti-purchase',
  w."corporation_id",
  w."year",
  w."month",
  'TAX_INVOICE_PURCHASE_UPLOAD'::"MonthlyTaskWaiveKey",
  w."waived_at",
  w."waived_by_user_id"
FROM "corporation_monthly_task_waives" w
WHERE w."task_key" = 'TAX_INVOICE_UPLOAD'
ON CONFLICT ("corporation_id", "year", "month", "task_key") DO NOTHING;

INSERT INTO "corporation_monthly_task_waives" (
  "id",
  "corporation_id",
  "year",
  "month",
  "task_key",
  "waived_at",
  "waived_by_user_id"
)
SELECT
  w."id" || '-ti-sales',
  w."corporation_id",
  w."year",
  w."month",
  'TAX_INVOICE_SALES_UPLOAD'::"MonthlyTaskWaiveKey",
  w."waived_at",
  w."waived_by_user_id"
FROM "corporation_monthly_task_waives" w
WHERE w."task_key" = 'TAX_INVOICE_UPLOAD'
ON CONFLICT ("corporation_id", "year", "month", "task_key") DO NOTHING;
