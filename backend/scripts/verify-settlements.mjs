import { PrismaClient } from '@prisma/client';

const p = new PrismaClient();

async function main() {
  const year = 2026;
  const month = 5;

  const runs = await p.payrollExpenseRun.findMany({
    where: { year, month, status: 'CONFIRMED' },
    orderBy: { confirmedAt: 'desc' },
    take: 3,
    include: {
      corporation: { select: { id: true, name: true } },
      journalEntries: { select: { id: true, payrollJournalSlot: true } },
    },
  });

  if (!runs.length) {
    console.log('No confirmed payroll runs for 2026-05');
    return;
  }

  const corpId = runs[0].corporationId;
  console.log('Corp:', runs[0].corporation.name, corpId);
  console.log(
    'Payroll journals:',
    runs[0].journalEntries.map((j) => j.payrollJournalSlot).join(', '),
  );

  const apEvents = await p.apPaymentEvent.findMany({
    where: { corporationId: corpId, status: 'POSTED' },
    include: { vendor: true, journalEntry: { include: { lines: true } } },
    orderBy: { paymentDate: 'asc' },
  });
  console.log('\nAP POSTED:', apEvents.length);
  for (const e of apEvents) {
    const debit = e.journalEntry?.lines.find((l) => l.side === 'DEBIT');
    console.log(
      `  ${e.vendor.tradeName} ${Number(e.amount)}원 | event.debit=${e.debitAccountTitle} | journal Dr ${debit?.accountTitle} · ${debit?.subAccountTitle ?? ''}`,
    );
  }

  const arEvents = await p.arCollectionEvent.findMany({
    where: { corporationId: corpId, status: 'POSTED' },
    include: { vendor: true, journalEntry: { include: { lines: true } } },
  });
  console.log('\nAR POSTED:', arEvents.length);
  for (const e of arEvents) {
    const debit = e.journalEntry?.lines.find((l) => l.side === 'DEBIT');
    console.log(
      `  ${e.vendor.tradeName} ${Number(e.amount)}원 | journal Dr ${debit?.accountTitle}`,
    );
  }

  const cardEvents = await p.paymentEvent.findMany({
    where: { corporationId: corpId, status: 'POSTED' },
    include: { journalEntry: { include: { lines: true } } },
  });
  console.log('\nCard POSTED:', cardEvents.length);
  for (const e of cardEvents) {
    const debit = e.journalEntry?.lines.find((l) => l.side === 'DEBIT');
    console.log(
      `  ${Number(e.amount)}원 | journal Dr ${debit?.accountTitle} · ${debit?.subAccountTitle ?? ''}`,
    );
  }

  const jLines = await p.journalEntryLine.findMany({
    where: {
      journalEntry: { corporationId: corpId, status: 'CONFIRMED' },
      accountTitle: {
        in: ['미지급급여', '예수금', '미지급금', '매출채권', '카드미지급금'],
      },
    },
    select: {
      accountTitle: true,
      subAccountTitle: true,
      side: true,
      amount: true,
    },
  });

  const bal = new Map();
  for (const l of jLines) {
    const key = `${l.accountTitle}|${l.subAccountTitle?.trim() || ''}`;
    const prev = bal.get(key) ?? 0;
    const amt = Number(l.amount);
    bal.set(key, prev + (l.side === 'CREDIT' ? amt : -amt));
  }

  console.log('\nRemaining liability/receivable balances (non-zero):');
  [...bal.entries()]
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([k, v]) => console.log(`  ${k.replace('|', ' · ')}: ${v}`));
}

main()
  .catch(console.error)
  .finally(() => p.$disconnect());
