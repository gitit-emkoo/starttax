/**
 * 이영희 2026-01~04 가상 확정 스냅샷 (기납부 누적 검증용).
 * 5월 귀속 테스트는 사용자가 앱에서 진행 — 본 스크립트는 5월 미수정.
 *
 * 급여: 총지급 2,700,000 / 비과세 200,000 / 과세 2,500,000
 * 간이세액(가족1): 35,600 / 지방 3,560 (국세청 2026-03 표)
 */
import { PrismaClient, PayrollPaymentStatus } from '@prisma/client';

const prisma = new PrismaClient();

const YEAR = 2026;
const PRIOR_MONTHS = [1, 2, 3, 4];
const EMPLOYEE_NAME = '이영희';

const GROSS = 2_700_000;
const NON_TAXABLE = 200_000;
const TAXABLE = 2_500_000;
const WITHHOLDING = 35_600;
const LOCAL = 3_560;
const TAX_TABLE_VERSION = '2026-03-01';

function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

async function main() {
  const corps = await prisma.corporation.findMany({
    where: { name: { contains: '303' } },
  });

  if (corps.length === 0) {
    throw new Error('이름에 303이 포함된 법인을 찾지 못했습니다.');
  }

  const corp = corps[0];
  const employee = await prisma.employee.findFirst({
    where: { corporationId: corp.id, name: EMPLOYEE_NAME },
  });

  if (!employee) {
    throw new Error(
      `[${corp.name}] 직원 "${EMPLOYEE_NAME}" 을(를) 찾지 못했습니다.`,
    );
  }

  const now = new Date();
  const seeded = [];

  for (const month of PRIOR_MONTHS) {
    const snap = await prisma.monthlyPayrollSnapshot.upsert({
      where: {
        corporationId_employeeId_year_month: {
          corporationId: corp.id,
          employeeId: employee.id,
          year: YEAR,
          month,
        },
      },
      create: {
        corporationId: corp.id,
        employeeId: employee.id,
        year: YEAR,
        month,
        monthKey: monthKey(YEAR, month),
        grossSalary: GROSS,
        nonTaxableAmount: NON_TAXABLE,
        taxableSalary: TAXABLE,
        withholdingTax: WITHHOLDING,
        localTax: LOCAL,
        isTaxOverridden: false,
        taxTableVersion: TAX_TABLE_VERSION,
        paymentStatus: PayrollPaymentStatus.ACCRUED_UNPAID,
        paymentDate: null,
        confirmed: true,
        confirmedAt: now,
      },
      update: {
        grossSalary: GROSS,
        nonTaxableAmount: NON_TAXABLE,
        taxableSalary: TAXABLE,
        withholdingTax: WITHHOLDING,
        localTax: LOCAL,
        isTaxOverridden: false,
        taxTableVersion: TAX_TABLE_VERSION,
        confirmed: true,
        confirmedAt: now,
      },
    });
    seeded.push({ month, id: snap.id, confirmed: snap.confirmed });
  }

  const priorSum = await prisma.monthlyPayrollSnapshot.aggregate({
    where: {
      corporationId: corp.id,
      employeeId: employee.id,
      year: YEAR,
      month: { lt: 5 },
      confirmed: true,
    },
    _sum: {
      grossSalary: true,
      taxableSalary: true,
      withholdingTax: true,
      localTax: true,
    },
    _count: true,
  });

  console.log('=== 이영희 1~4월 가상 확정 완료 ===');
  console.log('법인:', corp.name, corp.id);
  console.log('직원:', employee.name, employee.id);
  console.log('terminatedAt:', employee.terminatedAt?.toISOString?.() ?? null);
  console.log('심은 월:', seeded);

  console.log('\n--- 1~4월 합계 (5월 퇴사 YTD prior) ---');
  console.log({
    months: priorSum._count,
    grossSum: priorSum._sum.grossSalary,
    taxableSum: priorSum._sum.taxableSalary,
    withholdingSum: priorSum._sum.withholdingTax,
    localSum: priorSum._sum.localTax,
  });

  console.log('\n--- 5월 맞아요 후 기대값 (이영희만·동일 급여) ---');
  console.log({
    ytdMonths: 5,
    ytdGross: GROSS * 5,
    ytdTaxable: TAXABLE * 5,
    ytdWithheld: WITHHOLDING * 5,
    ytdLocalWithheld: LOCAL * 5,
    determinedTaxApprox: 0,
    a02AdjustmentApprox: -(WITHHOLDING * 5),
    note: '대표 등 다른 직원 있으면 A01·A10은 별도 합산',
  });

  console.log(
    '\n다음: 앱에서 5월 귀속 prepare → 맞아요 → 원천세 READY에서 A02·기납부 확인',
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
