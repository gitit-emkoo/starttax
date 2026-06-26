/**
 * 부가세 스모크 테스트용 — 2026년 1~5월 장부 마감 처리.
 * Usage: node scripts/seed-vat-test-closing-jan-may-2026.mjs [corporationNameContains]
 */
import { PrismaClient, MonthClosingReadinessStatus } from '@prisma/client';

const prisma = new PrismaClient();

const YEAR = 2026;
const MONTHS = [1, 2, 3, 4, 5];
const nameFilter = process.argv[2] ?? '';

function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

async function main() {
  const corps = await prisma.corporation.findMany({
    where: nameFilter ? { name: { contains: nameFilter } } : {},
    orderBy: { createdAt: 'desc' },
    take: nameFilter ? 5 : 10,
    select: { id: true, name: true },
  });

  if (corps.length === 0) {
    throw new Error(
      nameFilter
        ? `법인을 찾지 못했습니다 (filter: ${nameFilter})`
        : '법인이 없습니다.',
    );
  }

  const corp = corps.length === 1 ? corps[0] : corps[0];
  if (corps.length > 1) {
    console.log('여러 법인 — 최신 법인 사용:');
    for (const c of corps) {
      console.log(`  - ${c.name} (${c.id})`);
    }
    console.log(`\n선택: ${corp.name}\n`);
  }

  const now = new Date();
  const results = [];

  for (const month of MONTHS) {
    const row = await prisma.corporationMonthClosing.upsert({
      where: {
        corporationId_year_month: {
          corporationId: corp.id,
          year: YEAR,
          month,
        },
      },
      create: {
        corporationId: corp.id,
        year: YEAR,
        month,
        monthKey: monthKey(YEAR, month),
        readinessStatus: MonthClosingReadinessStatus.CLOSABLE,
        blockedReasons: [],
        summarySnapshot: { vatSmokeTest: true },
        evaluatedAt: now,
        closedAt: now,
      },
      update: {
        readinessStatus: MonthClosingReadinessStatus.CLOSABLE,
        blockedReasons: [],
        evaluatedAt: now,
        closedAt: now,
      },
    });
    results.push({
      month,
      monthKey: row.monthKey,
      closedAt: row.closedAt?.toISOString(),
    });
  }

  console.log('=== 부가세 테스트 마감 완료 (2026-01 ~ 2026-05) ===');
  console.log('법인:', corp.name, corp.id);
  console.log(JSON.stringify(results, null, 2));
  console.log('\n다음: 앱 부가세 화면 나갔다가 다시 들어오기');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
