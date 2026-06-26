import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const filings = await prisma.paymentStatementFiling.findMany({
    orderBy: [{ paymentYear: 'desc' }, { paymentMonth: 'desc' }],
    take: 5,
    include: {
      lines: { orderBy: { createdAt: 'asc' } },
    },
  });

  console.log('=== payment_statement_filings (latest 5) ===');
  if (filings.length === 0) {
    console.log('(no records)');
  }

  for (const f of filings) {
    const payload = f.hometaxPayload as Record<string, unknown> | null;
    console.log(
      JSON.stringify(
        {
          id: f.id,
          payment: `${f.paymentYear}-${String(f.paymentMonth).padStart(2, '0')}`,
          filingDue: `${f.filingYear}-${String(f.filingMonth).padStart(2, '0')}`,
          status: f.status,
          payeeCount: f.payeeCount,
          totalPayment: f.totalPayment.toString(),
          withholdingTax: f.withholdingTax.toString(),
          lineCount: f.lines.length,
          hasHometaxPayload: payload != null,
          payloadForm: payload?.form ?? null,
          filedAt: f.filedAt?.toISOString() ?? null,
          lines: f.lines.map((l) => ({
            payeeName: l.payeeName,
            grossAmount: l.grossAmount.toString(),
            withholdingTax: l.withholdingTax.toString(),
            businessNumber: l.businessRegistrationNumber,
          })),
        },
        null,
        2,
      ),
    );
  }

  const filedCount = await prisma.paymentStatementFiling.count({
    where: { status: 'FILED' },
  });
  const lineCount = await prisma.paymentStatementLine.count();
  console.log('--- summary ---');
  console.log(`FILED filings: ${filedCount}`);
  console.log(`Total lines (all months): ${lineCount}`);

  const filedWithLines = await prisma.paymentStatementFiling.findMany({
    where: { status: 'FILED' },
    include: { _count: { select: { lines: true } } },
  });
  const orphanFiled = filedWithLines.filter((f) => f._count.lines === 0);
  if (orphanFiled.length > 0) {
    console.log('WARN: FILED but no lines:', orphanFiled.map((f) => f.id));
  } else if (filedCount > 0) {
    console.log('OK: all FILED filings retain line rows');
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
