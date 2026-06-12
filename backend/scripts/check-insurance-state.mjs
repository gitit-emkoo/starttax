import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const corp = await prisma.corporation.findFirst({
    where: { name: { contains: '303' } },
  });
  if (!corp) throw new Error('테스트303 없음');

  const emps = await prisma.employee.findMany({
    where: { corporationId: corp.id },
    orderBy: [{ isRepresentative: 'desc' }, { name: 'asc' }],
  });

  console.log('=== employees (workersCompRate:', corp.workersCompRate, ') ===');
  for (const e of emps) {
    console.log({
      name: e.name,
      rep: e.isRepresentative,
      insuranceApplied: e.insuranceApplied,
      insuranceEnrolled: e.insuranceEnrolled,
      baseSalary: e.baseSalary,
    });
  }

  for (const month of [5, 6]) {
    const snaps = await prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId: corp.id, year: 2026, month },
      include: { employee: { select: { name: true } } },
      orderBy: { grossSalary: 'desc' },
    });
    console.log(`\n=== 2026-${String(month).padStart(2, '0')} snapshots (${snaps.length}) ===`);
    for (const s of snaps) {
      console.log({
        name: s.employee.name,
        confirmed: s.confirmed,
        gross: s.grossSalary,
        insEmpTotal: s.insuranceEmployeeTotal,
        insErTotal: s.insuranceEmployerTotal,
        netPay: s.netPay,
        insRate: s.insuranceRateVersion,
      });
    }
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
