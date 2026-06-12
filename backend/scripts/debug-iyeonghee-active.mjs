import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const corp = await prisma.corporation.findFirst({
  where: { name: { contains: '303' } },
});
const emps = await prisma.employee.findMany({
  where: { corporationId: corp.id },
  select: {
    name: true,
    isActive: true,
    terminatedAt: true,
    isRepresentative: true,
  },
});
console.log('=== employees ===');
console.log(emps);

const snaps = await prisma.monthlyPayrollSnapshot.findMany({
  where: { corporationId: corp.id, year: 2026, month: 5 },
  include: { employee: { select: { name: true } } },
});
console.log('=== may snapshots ===');
console.log(
  snaps.map((s) => ({
    name: s.employee.name,
    confirmed: s.confirmed,
    employeeId: s.employeeId,
  })),
);

const filing = await prisma.withholdingTaxFiling.findUnique({
  where: {
    corporationId_year_month: {
      corporationId: corp.id,
      year: 2026,
      month: 5,
    },
  },
});
console.log('=== filing status ===', filing?.status);

await prisma.$disconnect();
