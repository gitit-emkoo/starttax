const { PrismaClient } = require('@prisma/client');

async function main() {
  const prisma = new PrismaClient();
  try {
    const corp = await prisma.corporation.findFirst({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        createdAt: true,
        paymentCards: {
          where: { isActive: true },
          select: {
            issuerKey: true,
            issuerName: true,
            cardNumberLast4: true,
            payableSubAccountTitle: true,
            linkedBankAccount: { select: { bankName: true, accountLast4: true } },
          },
        },
        bankAccounts: {
          where: { isActive: true },
          select: { bankName: true, accountLast4: true },
        },
      },
    });

    if (!corp) {
      console.log('No corporation');
      return;
    }

    const corporationId = corp.id;
    console.log('=== Corporation ===');
    console.log(JSON.stringify(corp, null, 2));

    const vendors = await prisma.vendor.findMany({
      where: { corporationId, isActive: true },
      select: {
        id: true,
        tradeName: true,
        businessNumber: true,
        aliases: true,
      },
    });
    console.log('\n=== Vendors ===');
    console.log(JSON.stringify(vendors, null, 2));

    const apEvents = await prisma.apPaymentEvent.findMany({
      where: { corporationId },
      include: {
        vendor: { select: { tradeName: true } },
        bankTransaction: { select: { merchantName: true, amount: true, processingKind: true } },
        journalEntry: {
          include: {
            lines: {
              select: { accountTitle: true, subAccountTitle: true, side: true, amount: true },
            },
          },
        },
      },
      orderBy: { paymentDate: 'asc' },
    });
    console.log('\n=== AP Payment Events ===');
    console.log(JSON.stringify(apEvents, null, 2));

    const paymentEvents = await prisma.paymentEvent.findMany({
      where: { corporationId },
      include: {
        bankTransaction: { select: { merchantName: true, amount: true } },
        paymentCard: { select: { issuerName: true, payableSubAccountTitle: true } },
        journalEntry: {
          include: {
            lines: {
              select: { accountTitle: true, subAccountTitle: true, side: true, amount: true },
            },
          },
        },
      },
    });
    console.log('\n=== Card Payment Events ===');
    console.log(JSON.stringify(paymentEvents, null, 2));

    const cardPayableLines = await prisma.journalEntryLine.findMany({
      where: {
        accountTitle: '카드미지급금',
        journalEntry: { corporationId, status: 'CONFIRMED' },
      },
      select: {
        side: true,
        amount: true,
        subAccountTitle: true,
        journalEntry: {
          select: {
            entryKind: true,
            entryDate: true,
            paymentEventId: true,
            transactionId: true,
          },
        },
      },
      orderBy: { journalEntry: { entryDate: 'asc' } },
    });

    const bySub = new Map();
    for (const l of cardPayableLines) {
      const sub = l.subAccountTitle || '(null)';
      const b = bySub.get(sub) || { credit: 0, debit: 0, lines: [] };
      const amt = Number(l.amount);
      if (l.side === 'CREDIT') b.credit += amt;
      else b.debit += amt;
      b.lines.push(l);
      bySub.set(sub, b);
    }
    console.log('\n=== Card Payable by subAccount ===');
    for (const [sub, b] of bySub) {
      console.log(sub, 'balance=', b.credit - b.debit, 'credit=', b.credit, 'debit=', b.debit);
    }

    const apLines = await prisma.journalEntryLine.findMany({
      where: {
        accountTitle: { in: ['미지급금', '선급금'] },
        journalEntry: { corporationId, status: 'CONFIRMED' },
      },
      select: {
        accountTitle: true,
        subAccountTitle: true,
        side: true,
        amount: true,
        journalEntry: { select: { entryKind: true, apPaymentEventId: true } },
      },
    });
    console.log('\n=== AP/Prepaid journal lines ===');
    console.log(JSON.stringify(apLines, null, 2));

    const baknaru = await prisma.transactionRaw.findMany({
      where: {
        corporationId,
        OR: [
          { merchantName: { contains: '박나루' } },
          { vendor: { tradeName: { contains: '박소정' } } },
        ],
      },
      select: {
        id: true,
        merchantName: true,
        amount: true,
        processingKind: true,
        status: true,
        vendor: { select: { tradeName: true, businessNumber: true } },
      },
    });
    console.log('\n=== Bak Naru related transactions ===');
    console.log(JSON.stringify(baknaru, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
