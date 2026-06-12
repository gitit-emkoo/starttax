import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const r = await prisma.monthlyPayrollSnapshot.update({
    where: {
      corporationId_employeeId_year_month: {
        corporationId: 'cmq0c7sp10001gyz777pdzck4',
        employeeId: 'cmq0u5icp0001qvphkf9ao23e',
        year: 2026,
        month: 5,
      },
    },
    data: {
      grossSalary: 600000,
      nonTaxableAmount: 150000,
      taxableSalary: 450000,
      withholdingTax: 0,
      localTax: 0,
      paymentStatus: 'ACCRUED_UNPAID',
      paymentDate: null,
    },
  });
  console.log('snapshot ok', r.grossSalary);

  await prisma.employee.update({
    where: { id: 'cmq0u5icp0001qvphkf9ao23e' },
    data: {
      baseSalary: 600000,
      defaultNonTaxableMeal: 150000,
      setupSavedAt: new Date(),
    },
  });
  console.log('employee ok');
}

main()
  .catch((e) => {
    console.error('ERROR', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
