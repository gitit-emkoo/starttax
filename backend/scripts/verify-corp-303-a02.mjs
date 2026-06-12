import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const corps = await prisma.corporation.findMany({
    where: { name: { contains: '303' } },
  });

  for (const corp of corps) {
    const filing = await prisma.withholdingTaxFiling.findFirst({
      where: { corporationId: corp.id, year: 2026, month: 5 },
    });
    const emps = await prisma.employee.findMany({
      where: { corporationId: corp.id },
      orderBy: { createdAt: 'asc' },
    });
    const snaps = await prisma.monthlyPayrollSnapshot.findMany({
      where: {
        corporationId: corp.id,
        year: 2026,
        month: 5,
        confirmed: true,
      },
      include: {
        employee: {
          select: {
            name: true,
            terminatedAt: true,
            isRepresentative: true,
          },
        },
      },
    });

    console.log('=== CORP', corp.name, '===');
    console.log(
      'FILING status',
      filing?.status,
      'employeeCount',
      filing?.employeeCount,
      'totalGross',
      filing?.totalGross,
      'withholdingTax',
      filing?.withholdingTax,
    );

    console.log(
      'EMPLOYEES',
      emps.map((e) => ({
        name: e.name,
        rep: e.isRepresentative,
        terminatedAt: e.terminatedAt?.toISOString?.().slice(0, 10) ?? null,
        active: e.isActive,
        base: e.baseSalary,
        meal: e.defaultNonTaxableMeal,
      })),
    );

    console.log(
      'SNAPS 2026-05',
      snaps.map((s) => ({
        name: s.employee.name,
        gross: s.grossSalary,
        nonTax: s.nonTaxableAmount,
        taxable: s.taxableSalary,
        wh: s.withholdingTax,
        term: s.employee.terminatedAt?.toISOString?.().slice(0, 10) ?? null,
      })),
    );

    const bd = filing?.hometaxBreakdown;
    if (bd && typeof bd === 'object') {
      const { a01, a02, a10 } = bd;
      const sumGross = snaps.reduce((a, s) => a + s.grossSalary, 0);
      const sumWh = snaps.reduce((a, s) => a + s.withholdingTax, 0);

      console.log('HOMETAX a01', a01);
      console.log('HOMETAX a02', a02);
      console.log('HOMETAX a10', a10);

      console.log('CHECKS', {
        a01CountMatchesSnaps: a01.employeeCount === snaps.length,
        a01GrossMatches: a01.totalGross === sumGross,
        a01WhMatches: a01.withholdingTax === sumWh,
        a10WhEqualsA01plusA02:
          a10.withholdingTax === a01.withholdingTax + a02.withholdingTax,
        a02CountIsResignees: a02.employeeCount,
        uiA10Expected: a01.withholdingTax + a02.withholdingTax,
      });
    } else {
      console.log('NO hometaxBreakdown on filing');
    }
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
