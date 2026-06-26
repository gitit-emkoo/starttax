import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const corpId = 'cmqg0de0m0001iqekit25lx1l';

async function main() {
  const filing = await prisma.vatFiling.findFirst({
    where: { corporationId: corpId, filingKey: '2026-H1-FINAL' },
  });
  if (!filing) {
    console.log('FAIL: filing 없음');
    process.exit(1);
  }

  const paperCount = await prisma.transactionRaw.count({
    where: {
      corporationId: corpId,
      sourceType: 'PAPER_TAX_INVOICE',
      transactionDate: { gte: filing.periodStart, lte: filing.periodEnd },
    },
  });

  const unconfirmed = await prisma.transactionRaw.count({
    where: {
      corporationId: corpId,
      transactionDate: { gte: filing.periodStart, lte: filing.periodEnd },
      status: { not: 'ACCOUNTING_CONFIRMED' },
    },
  });

  const ok =
    filing.status === 'FILED' &&
    filing.filedAt != null &&
    filing.confirmedAt != null &&
    filing.omissionCheckCompletedAt != null &&
    paperCount === 0 &&
    unconfirmed === 0 &&
    Number(filing.primaryNetVat) === 0;

  console.log('status:', filing.status);
  console.log('omissionCheckCompletedAt:', filing.omissionCheckCompletedAt?.toISOString() ?? null);
  console.log('confirmedAt:', filing.confirmedAt?.toISOString() ?? null);
  console.log('filedAt:', filing.filedAt?.toISOString() ?? null);
  console.log('paperCount:', paperCount);
  console.log('unconfirmed:', unconfirmed);
  console.log('primaryNetVat:', String(filing.primaryNetVat));
  console.log(ok ? 'OK' : 'FAIL');
  process.exit(ok ? 0 : 1);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
