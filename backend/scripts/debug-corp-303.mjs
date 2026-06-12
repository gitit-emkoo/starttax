import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const corps = await prisma.corporation.findMany({
    where: { name: { contains: '303' } },
    select: { id: true, name: true },
  });
  console.log('CORPS', JSON.stringify(corps, null, 2));

  for (const corp of corps) {
    const emps = await prisma.employee.findMany({
      where: { corporationId: corp.id },
      orderBy: { createdAt: 'asc' },
    });
    console.log(`EMPLOYEES [${corp.name}]`, JSON.stringify(emps, null, 2));

    const snaps = await prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId: corp.id },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    console.log(`SNAPSHOTS [${corp.name}]`, JSON.stringify(snaps, null, 2));
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
