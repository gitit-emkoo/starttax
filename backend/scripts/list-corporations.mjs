import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const filter = process.argv[2] ?? '';

async function main() {
  const corps = await prisma.corporation.findMany({
    where: filter
      ? {
          OR: [
            { name: { contains: filter, mode: 'insensitive' } },
            { id: filter },
          ],
        }
      : {},
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: { id: true, name: true, createdAt: true },
  });

  console.log(JSON.stringify(corps, null, 2));
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
