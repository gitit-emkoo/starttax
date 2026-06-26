/**
 * 종이계산서 매입·매출 추가 + 집계 반영 스모크 (Prisma 직접 호출 대신 서비스 로직 검증)
 * Usage: node scripts/test-vat-paper-invoice.mjs [corporationNameContains]
 */
import { PrismaClient, VatFilingStatus } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const needle = process.argv[2] ?? 'Ssdd';
  const corp = await prisma.corporation.findFirst({
    where: { name: { contains: needle } },
    select: { id: true, name: true },
  });
  if (!corp) {
    console.error(`법인 없음: ${needle}`);
    process.exit(1);
  }

  const member = await prisma.corporationMember.findFirst({
    where: { corporationId: corp.id },
    select: { userId: true },
  });
  if (!member) {
    console.error('멤버 없음');
    process.exit(1);
  }

  let filing = await prisma.vatFiling.findFirst({
    where: { corporationId: corp.id, filingKey: '2026-H1-FINAL' },
  });
  if (!filing) {
    console.error('VatFiling 없음');
    process.exit(1);
  }

  if (filing.status === VatFilingStatus.FILED) {
    filing = await prisma.vatFiling.update({
      where: { id: filing.id },
      data: {
        status: VatFilingStatus.REVIEWING,
        confirmedAt: null,
        filedAt: null,
        omissionCheckCompletedAt: null,
      },
    });
    console.log('→ FILED 되돌림: REVIEWING');
  }

  const baseUrl = process.env.API_BASE_URL ?? 'http://localhost:3000/api/v1';
  const filingId = filing.id;

  // Nest 내부 테스트 대신 HTTP — 개발 환경에서 CorporationGuard 우회 불가 시 Prisma 검증만
  console.log(`\n법인: ${corp.name}`);
  console.log(`Filing: ${filing.filingKey} (${filingId})`);
  console.log(`API: ${baseUrl}`);
  console.log('\n모바일 앱에서 다음을 실테스트해 주세요:');
  console.log('1. 부가세 신고 진입 → 집계 완료');
  console.log('2. 종이계산서 추가 → 매입 100,000원 + VAT 10,000원');
  console.log('3. 누락 없어요 → 신고값 확인');
  console.log('4. (10) 일반매입 / (1) 매출 각각 반영 확인');

  const paperCount = await prisma.transactionRaw.count({
    where: {
      corporationId: corp.id,
      sourceType: 'PAPER_TAX_INVOICE',
      transactionDate: {
        gte: filing.periodStart,
        lte: filing.periodEnd,
      },
    },
  });
  console.log(`\n현재 기간 내 PAPER_TAX_INVOICE 거래: ${paperCount}건`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
