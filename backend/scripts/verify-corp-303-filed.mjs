/**
 * 테스트303 · 2026-05 FILED 저장값 대조
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const EXPECT = {
  status: 'FILED',
  employeeCount: 3,
  totalGross: 10_700_000,
  a01_wh: 429_590,
  a01_refund: 178_000,
  a01_net: 251_590,
  a02_adj: -178_000,
  step5: 251_590,
  taxTableVersion: '2026-03-01',
};

async function main() {
  const corp = await prisma.corporation.findFirst({
    where: { name: { contains: '303' } },
  });
  if (!corp) throw new Error('테스트303 법인 없음');

  const filing = await prisma.withholdingTaxFiling.findUnique({
    where: {
      corporationId_year_month: {
        corporationId: corp.id,
        year: 2026,
        month: 5,
      },
    },
  });
  if (!filing) throw new Error('2026-05 filing 없음');

  const snaps = await prisma.monthlyPayrollSnapshot.findMany({
    where: { corporationId: corp.id, year: 2026, month: 5 },
    include: {
      employee: {
        select: { name: true, isActive: true, terminatedAt: true },
      },
    },
    orderBy: { grossSalary: 'desc' },
  });

  const iy = await prisma.employee.findFirst({
    where: { corporationId: corp.id, name: '이영희' },
  });

  const iyPrior = await prisma.monthlyPayrollSnapshot.findMany({
    where: {
      corporationId: corp.id,
      year: 2026,
      month: { lt: 5 },
      employee: { name: '이영희' },
    },
    orderBy: { month: 'asc' },
  });

  const bd = filing.hometaxBreakdown ?? {};

  const checks = [
    ['status', filing.status, EXPECT.status],
    ['employeeCount', filing.employeeCount, EXPECT.employeeCount],
    ['totalGross', filing.totalGross, EXPECT.totalGross],
    ['filing.withholdingTax (=A01 스냅샷합)', filing.withholdingTax, EXPECT.a01_wh],
    ['a01.withholdingTax', bd.a01?.withholdingTax, EXPECT.a01_wh],
    ['a01.monthlyRefundOffset', bd.a01?.monthlyRefundOffset, EXPECT.a01_refund],
    ['a01.netTax', bd.a01?.netTax, EXPECT.a01_net],
    ['a02.withholdingTax', bd.a02?.withholdingTax, EXPECT.a02_adj],
    ['a10.netTax', bd.a10?.netTax, EXPECT.a01_net],
    ['payment.incomeTaxDue', bd.payment?.incomeTaxDue, EXPECT.step5],
    ['taxTableVersion', filing.taxTableVersion, EXPECT.taxTableVersion],
  ];

  console.log('=== 테스트303 · 2026-05 FILED 검증 ===\n');
  let pass = 0;
  let fail = 0;
  for (const [label, actual, expected] of checks) {
    const ok = actual === expected;
    console.log(`${ok ? '✅' : '❌'} ${label}: ${actual} ${ok ? '' : `(기대 ${expected})`}`);
    if (ok) pass += 1;
    else fail += 1;
  }

  console.log('\n=== May 스냅샷 (개별) ===');
  for (const s of snaps) {
    console.log(
      `  ${s.employee.name}: gross=${s.grossSalary} taxable=${s.taxableSalary} wh=${s.withholdingTax} confirmed=${s.confirmed}`,
    );
  }

  const snapWhSum = snaps.reduce((a, s) => a + s.withholdingTax, 0);
  console.log(`\n스냅샷 withholding 합 = filing.withholdingTax: ${snapWhSum === filing.withholdingTax ? '✅' : '❌'} (${snapWhSum} vs ${filing.withholdingTax})`);

  console.log('\n=== 이영희 1~4월 기납부 ===');
  const priorSum = iyPrior.reduce((a, s) => a + s.withholdingTax, 0);
  console.log(iyPrior.map((s) => `  ${s.month}월: ${s.withholdingTax}`).join('\n'));
  console.log(`  합계: ${priorSum} (기대 142,400)`);

  const iyLine = bd.a02?.lines?.find((l) => l.employeeName === '이영희');
  if (iyLine) {
    console.log('\n=== A02 이영희 라인 ===');
    console.log({
      ytdGross: iyLine.ytdGross,
      ytdTaxable: iyLine.ytdTaxable,
      ytdWithheld: iyLine.ytdWithheld,
      determinedTax: iyLine.determinedTax,
      adjustmentTax: iyLine.adjustmentTax,
    });
  }

  console.log('\n=== 이영희 직원 상태 (FILED 후) ===');
  console.log({
    isActive: iy?.isActive,
    terminatedAt: iy?.terminatedAt?.toISOString?.() ?? iy?.terminatedAt,
  });

  console.log(`\n결과: ${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
