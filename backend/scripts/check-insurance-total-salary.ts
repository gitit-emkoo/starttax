/**
 * 보수총액 연간 합산 점검
 *
 * Usage: npx ts-node scripts/check-insurance-total-salary.ts [fiscalYear]
 */
import { PrismaClient, WithholdingTaxFilingStatus } from '@prisma/client';
import { aggregateInsuranceTotalSalaryFromSnapshots } from '../src/insurance-total-salary/insurance-total-salary-aggregation.util';

const prisma = new PrismaClient();

async function main() {
  const fiscalYear = Number(process.argv[2]) || new Date().getFullYear() - 1;

  const corporations = await prisma.corporation.findMany({
    select: { id: true, name: true },
    take: 3,
  });

  console.log(`=== insurance total salary · fiscalYear=${fiscalYear} ===\n`);

  for (const corp of corporations) {
    const filedMonths = (
      await prisma.withholdingTaxFiling.findMany({
        where: {
          corporationId: corp.id,
          year: fiscalYear,
          status: WithholdingTaxFilingStatus.FILED,
        },
        select: { month: true },
        orderBy: { month: 'asc' },
      })
    ).map((f) => f.month);

    const snapshots = await prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId: corp.id, year: fiscalYear },
      include: { employee: true },
    });

    const aggregation = aggregateInsuranceTotalSalaryFromSnapshots({
      fiscalYear,
      filedMonths,
      snapshots,
    });

    const filing = await prisma.insuranceTotalSalaryFiling.findUnique({
      where: {
        corporationId_fiscalYear: {
          corporationId: corp.id,
          fiscalYear,
        },
      },
    });

    console.log(
      `[${corp.name}]`,
      JSON.stringify(
        {
          filedMonths,
          employeeCount: aggregation.totals.employeeCount,
          totalSalary: aggregation.totals.totalSalary,
          employees: aggregation.employees.map((e) => ({
            name: e.payeeName,
            gross: e.annualGrossSalary,
            terminated: e.isTerminated,
          })),
          filingStatus: filing?.status ?? null,
        },
        null,
        2,
      ),
    );
    console.log('');
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
