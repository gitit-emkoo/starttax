const { PrismaClient } = require('@prisma/client');
const { computeApPayableBalances } = require('../dist/reconciliation/ap-settlement/ap-payable-balance.util');

async function main() {
  const prisma = new PrismaClient();
  const corporationId = 'cmpyy7whk000112fu9rlu3rmw';
  const vendorId = 'cmpyy9kp7002g12fuq9oyenjv';

  try {
    const vendor = await prisma.vendor.findUnique({ where: { id: vendorId } });
    const { total, byVendor } = await computeApPayableBalances(prisma, corporationId);
    const row = byVendor.find((v) => v.vendorId === vendorId);

    const lines = await prisma.journalEntryLine.findMany({
      where: {
        journalEntry: { corporationId, status: 'CONFIRMED' },
        OR: [
          { accountTitle: '미지급금', subAccountTitle: vendor.tradeName },
          { accountTitle: '선급금', subAccountTitle: vendor.tradeName },
        ],
      },
      select: {
        accountTitle: true,
        side: true,
        amount: true,
        journalEntry: { select: { entryKind: true } },
      },
    });

    let apCredit = 0;
    let apDebit = 0;
    let prepaidDebit = 0;
    let prepaidCredit = 0;
    for (const l of lines) {
      const n = Number(l.amount);
      if (l.accountTitle === '미지급금') {
        if (l.side === 'CREDIT') apCredit += n;
        else apDebit += n;
      } else if (l.side === 'DEBIT') prepaidDebit += n;
      else prepaidCredit += n;
    }

    console.log(
      JSON.stringify(
        {
          tradeName: vendor.tradeName,
          businessNumber: vendor.businessNumber,
          computeApPayableBalances_row: row,
          apBalance_manual: apCredit - apDebit,
          prepaidBalance_manual: prepaidDebit - prepaidCredit,
          totalApPayable: total,
        },
        null,
        2,
      ),
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
