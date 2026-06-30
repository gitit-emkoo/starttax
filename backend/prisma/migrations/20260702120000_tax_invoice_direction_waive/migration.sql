-- Enum values must commit before use (separate migration from data backfill).
ALTER TYPE "MonthlyTaskWaiveKey" ADD VALUE 'TAX_INVOICE_PURCHASE_UPLOAD';
ALTER TYPE "MonthlyTaskWaiveKey" ADD VALUE 'TAX_INVOICE_SALES_UPLOAD';
