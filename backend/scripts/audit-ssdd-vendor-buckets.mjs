import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const corpId = 'cmqg0de0m0001iqekit25lx1l';

async function main() {
  const filing = await prisma.vatFiling.findFirst({
    where: { corporationId: corpId, filingKey: '2026-H1-FINAL' },
  });
  console.log('omissionCheckCompletedAt:', filing?.omissionCheckCompletedAt?.toISOString() ?? null);
  console.log('confirmedAt:', filing?.confirmedAt?.toISOString() ?? null);

  const vendors = ['6260202857', '6258703665'];
  for (const bn of vendors) {
    const v = await prisma.vendor.findFirst({
      where: { corporationId: corpId, businessNumber: bn },
      include: {
        transactions: {
          where: { sourceType: 'PAPER_TAX_INVOICE' },
          select: { amount: true, processingKind: true, transactionDate: true, merchantName: true },
        },
      },
    });
    if (!v) continue;
    const ap = v.transactions
      .filter((t) => t.processingKind === 'AP_OCCURRENCE')
      .reduce((s, t) => s + Number(t.amount), 0);
    const ar = v.transactions
      .filter((t) => t.processingKind === 'AR_OCCURRENCE')
      .reduce((s, t) => s + Number(t.amount), 0);
    console.log(`\n${v.tradeName} (${bn})`);
    console.log(`  AP(미지급) 누적: ${ap}원`);
    console.log(`  AR(매출채권) 누적: ${ar}원`);
    for (const t of v.transactions) {
      console.log(`  - ${t.transactionDate.toISOString().slice(0, 10)} ${t.processingKind} ${t.amount}`);
    }
  }

  // 버킷 (1)(10) 거래 ID 포함 여부
  const paperIds = (
    await prisma.transactionRaw.findMany({
      where: { corporationId: corpId, sourceType: 'PAPER_TAX_INVOICE' },
      select: { id: true, processingKind: true },
    })
  ).map((t) => ({ id: t.id, kind: t.processingKind }));

  console.log('\n--- paper tx ids for bucket check ---');
  for (const t of paperIds) {
    console.log(`  ${t.kind}: ${t.id}`);
  }
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
