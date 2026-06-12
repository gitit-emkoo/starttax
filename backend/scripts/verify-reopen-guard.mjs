import { PrismaClient } from '@prisma/client';
import {
  assertPayrollReopenAllowed,
  countPostedPayrollSettlementsForMonth,
} from '../dist/payroll/payroll-reopen-guard.util.js';

const p = new PrismaClient();

async function main() {
  const run = await p.payrollExpenseRun.findFirst({
    where: { year: 2026, month: 5, status: 'CONFIRMED' },
    orderBy: { confirmedAt: 'desc' },
    include: { corporation: { select: { name: true } } },
  });

  if (!run) {
    console.log('No confirmed payroll run for 2026-05');
    return;
  }

  const { corporationId, year, month } = run;
  console.log('Corp:', run.corporation.name, corporationId);

  const count = await countPostedPayrollSettlementsForMonth(
    p,
    corporationId,
    year,
    month,
  );
  console.log('Posted payroll settlements (예수금·미지급급여):', count);

  try {
    await assertPayrollReopenAllowed(p, corporationId, year, month);
    console.log('Reopen guard: ALLOW');
  } catch (e) {
    const body = e?.response?.error ?? e?.response ?? {};
    console.log('Reopen guard: BLOCKED', body.code ?? e.message);
    console.log('Message:', body.message ?? '');
  }
}

main()
  .catch(console.error)
  .finally(() => p.$disconnect());
