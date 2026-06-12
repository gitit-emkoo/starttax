import { PrismaClient, WithholdingTaxFilingStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const filings = await prisma.withholdingTaxFiling.findMany({
    orderBy: [{ year: 'desc' }, { month: 'desc' }],
    take: 10,
    select: {
      id: true,
      corporationId: true,
      year: true,
      month: true,
      status: true,
      employeeCount: true,
      totalGross: true,
      withholdingTax: true,
      confirmedAt: true,
      filedAt: true,
      filedByUserId: true,
    },
  });

  console.log('=== withholding_tax_filings (latest 10) ===');
  for (const f of filings) {
    console.log(
      JSON.stringify(
        {
          ...f,
          confirmedAt: f.confirmedAt?.toISOString() ?? null,
          filedAt: f.filedAt?.toISOString() ?? null,
        },
        null,
        0,
      ),
    );
  }

  const filedCount = await prisma.withholdingTaxFiling.count({
    where: { status: WithholdingTaxFilingStatus.FILED },
  });
  const readyCount = await prisma.withholdingTaxFiling.count({
    where: { status: WithholdingTaxFilingStatus.READY },
  });
  console.log('\n=== counts ===');
  console.log(`READY: ${readyCount}, FILED: ${filedCount}`);

  const filed = filings.find((f) => f.status === WithholdingTaxFilingStatus.FILED);
  if (filed) {
    const snaps = await prisma.monthlyPayrollSnapshot.findMany({
      where: {
        corporationId: filed.corporationId,
        year: filed.year,
        month: filed.month,
      },
      select: {
        confirmed: true,
        grossSalary: true,
        withholdingTax: true,
      },
    });
    const sumGross = snaps.reduce((a, s) => a + s.grossSalary, 0);
    const sumWh = snaps.reduce((a, s) => a + s.withholdingTax, 0);
    console.log('\n=== FILED consistency ===');
    console.log(
      JSON.stringify(
        {
          snapshotCount: snaps.length,
          allConfirmed: snaps.every((s) => s.confirmed),
          filingEmployeeCount: filed.employeeCount,
          sumGrossMatches: sumGross === filed.totalGross,
          sumWithholdingMatches: sumWh === filed.withholdingTax,
        },
        null,
        2,
      ),
    );
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
