import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const CORP_FILTER = process.argv[2] ?? 'Ssdd';

async function main() {
  const corp = await prisma.corporation.findFirst({
    where: { name: { contains: CORP_FILTER } },
    select: { id: true, name: true },
  });
  if (!corp) throw new Error(`법인 없음: ${CORP_FILTER}`);

  const closings = await prisma.corporationMonthClosing.findMany({
    where: { corporationId: corp.id, year: 2026, month: { lte: 5 } },
    orderBy: { month: 'asc' },
    select: { month: true, closedAt: true },
  });

  const unconfirmed = await prisma.transactionRaw.findMany({
    where: {
      corporationId: corp.id,
      transactionDate: {
        gte: new Date('2026-01-01'),
        lte: new Date('2026-06-30'),
      },
      status: { not: 'ACCOUNTING_CONFIRMED' },
    },
    select: {
      id: true,
      transactionDate: true,
      status: true,
      merchantName: true,
      sourceType: true,
    },
  });

  console.log('===', corp.name, corp.id, '===');
  console.log('closings 1-5:', closings);
  console.log('unconfirmed Jan-Jun:', unconfirmed.length);
  if (unconfirmed.length) {
    console.log(JSON.stringify(unconfirmed, null, 2));
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
