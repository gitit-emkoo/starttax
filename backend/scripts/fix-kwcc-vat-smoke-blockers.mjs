import { PrismaClient } from '@prisma/client';

const IDS = [
  'cmpyyb3dt006912fuhebkjszs',
  'cmpyyb3dt006a12fuhuveevqg',
  'cmpyyb3dt006b12fupiysh3d7',
  'cmpyyb3dt006c12fubnqu75lt',
  'cmpyyb3dt006d12funa96rnn0',
  'cmpzdsufi0006574bpgxqg8nq',
];

const prisma = new PrismaClient();

async function main() {
  const corp = await prisma.corporation.findFirst({
    where: { name: { contains: 'Kwcc' } },
  });
  if (!corp) throw new Error('Kwcc not found');

  const moved = await prisma.transactionRaw.updateMany({
    where: { corporationId: corp.id, id: { in: IDS } },
    data: { transactionDate: new Date('2026-07-01T00:00:00.000Z') },
  });

  const unconfirmed = await prisma.transactionRaw.count({
    where: {
      corporationId: corp.id,
      transactionDate: {
        gte: new Date('2026-01-01'),
        lte: new Date('2026-06-30'),
      },
      status: { not: 'ACCOUNTING_CONFIRMED' },
    },
  });

  console.log('moved transactions:', moved.count);
  console.log('unconfirmed in Jan-Jun:', unconfirmed);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
