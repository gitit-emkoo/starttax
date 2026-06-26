import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const corp = await prisma.corporation.findFirst({
    where: { name: { contains: 'Kwcc' } },
    select: { id: true, name: true },
  });
  if (!corp) throw new Error('Kwcc not found');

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
    take: 20,
  });

  console.log('unconfirmed count:', unconfirmed.length);
  console.log(JSON.stringify(unconfirmed, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
