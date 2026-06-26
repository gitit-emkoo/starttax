/**
 * 근로 지급명세서 연간 합산 점검 — FILED 원천세 + 급여대장 스냅샷 → aggregation
 *
 * Usage: npx ts-node scripts/check-employed-income-aggregation.ts [taxYear]
 */
import { PrismaClient, WithholdingTaxFilingStatus } from '@prisma/client';
import { aggregateEmployedIncomeFromSnapshots } from '../src/payment-statement/employed-income-aggregation.util';
import { buildEmployedIncomeHometaxPayload } from '../src/payment-statement/employed-income-hometax-payload.util';

const prisma = new PrismaClient();

async function main() {
  const taxYear = Number(process.argv[2]) || new Date().getFullYear() - 1;

  const corporations = await prisma.corporation.findMany({
    select: { id: true, name: true },
    take: 5,
  });

  if (corporations.length === 0) {
    console.log('(no corporations)');
    return;
  }

  console.log(`=== employed income aggregation · taxYear=${taxYear} ===\n`);

  for (const corp of corporations) {
    const filedFilings = await prisma.withholdingTaxFiling.findMany({
      where: {
        corporationId: corp.id,
        year: taxYear,
        status: WithholdingTaxFilingStatus.FILED,
      },
      select: { month: true },
      orderBy: { month: 'asc' },
    });

    const filedMonths = filedFilings.map((f) => f.month);

    const snapshots = await prisma.monthlyPayrollSnapshot.findMany({
      where: { corporationId: corp.id, year: taxYear },
      include: { employee: true },
    });

    const aggregation = aggregateEmployedIncomeFromSnapshots({
      taxYear,
      filedMonths,
      snapshots,
    });

    const filing = await prisma.paymentStatementFiling.findUnique({
      where: {
        corporationId_kind_paymentYear_paymentMonth: {
          corporationId: corp.id,
          kind: 'EMPLOYED_INCOME',
          paymentYear: taxYear,
          paymentMonth: 12,
        },
      },
      select: {
        id: true,
        status: true,
        payeeCount: true,
        totalPayment: true,
        withholdingTax: true,
        hometaxPayload: true,
      },
    });

    const payload =
      aggregation.employees.length > 0
        ? buildEmployedIncomeHometaxPayload(aggregation)
        : null;

    console.log(`[${corp.name}] id=${corp.id}`);
    console.log(
      JSON.stringify(
        {
          filedMonths,
          missingMonths: aggregation.missingMonths,
          employeeCount: aggregation.totals.employeeCount,
          grossSalary: aggregation.totals.grossSalary,
          withholding: aggregation.totals.withholdingTax + aggregation.totals.localTax,
          employees: aggregation.employees.map((e) => ({
            name: e.payeeName,
            months: e.monthCount,
            gross: e.grossSalary,
          })),
          filingRecord: filing
            ? {
                id: filing.id,
                status: filing.status,
                payeeCount: filing.payeeCount,
                totalPayment: filing.totalPayment.toString(),
              }
            : null,
          payloadForm: (filing?.hometaxPayload as { form?: string } | null)?.form ?? null,
          dryRunPayloadForm: payload?.form ?? null,
          dryRunPayeeCount: payload?.payeeCount ?? 0,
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
