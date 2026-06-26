-- CreateEnum
CREATE TYPE "PaymentStatementKind" AS ENUM ('SIMPLE_BUSINESS_INCOME');

-- CreateEnum
CREATE TYPE "PaymentStatementFilingStatus" AS ENUM ('NOT_STARTED', 'READY_TO_FILE', 'FILED');

-- CreateTable
CREATE TABLE "payment_statement_filings" (
    "id" TEXT NOT NULL,
    "corporation_id" TEXT NOT NULL,
    "kind" "PaymentStatementKind" NOT NULL,
    "payment_year" INTEGER NOT NULL,
    "payment_month" INTEGER NOT NULL,
    "filing_year" INTEGER NOT NULL,
    "filing_month" INTEGER NOT NULL,
    "total_payment" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "withholding_tax" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "payee_count" INTEGER NOT NULL DEFAULT 0,
    "status" "PaymentStatementFilingStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "hometax_payload" JSONB,
    "prepared_at" TIMESTAMP(3),
    "filed_at" TIMESTAMP(3),
    "filed_by_user_id" TEXT,
    "receipt_number" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_statement_filings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_statement_lines" (
    "id" TEXT NOT NULL,
    "filing_id" TEXT NOT NULL,
    "payee_name" TEXT NOT NULL,
    "business_registration_number" TEXT,
    "payment_date" DATE NOT NULL,
    "gross_amount" DECIMAL(18,0) NOT NULL,
    "withholding_tax" DECIMAL(18,0) NOT NULL DEFAULT 0,
    "source_transaction_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_statement_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_statement_filings_corporation_id_filing_year_filing_m_idx" ON "payment_statement_filings"("corporation_id", "filing_year", "filing_month");

-- CreateIndex
CREATE UNIQUE INDEX "payment_statement_filings_corporation_id_kind_payment_year_key" ON "payment_statement_filings"("corporation_id", "kind", "payment_year", "payment_month");

-- CreateIndex
CREATE INDEX "payment_statement_lines_filing_id_idx" ON "payment_statement_lines"("filing_id");

-- AddForeignKey
ALTER TABLE "payment_statement_filings" ADD CONSTRAINT "payment_statement_filings_corporation_id_fkey" FOREIGN KEY ("corporation_id") REFERENCES "corporations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_statement_lines" ADD CONSTRAINT "payment_statement_lines_filing_id_fkey" FOREIGN KEY ("filing_id") REFERENCES "payment_statement_filings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
