/**
 * 스모크용 VatFiling 초기화 (docs/30 — 로컬 플로우 검증)
 *
 * Usage:
 *   node scripts/reset-vat-filing-for-smoke.mjs Ssdd --list
 *   node scripts/reset-vat-filing-for-smoke.mjs Ssdd --current
 *   node scripts/reset-vat-filing-for-smoke.mjs Ssdd 2026-H1-FINAL
 *
 * 서버 API와 동일: VAT_SMOKE_RESET_ENABLED 는 스크립트에는 불필요 (DB 직접)
 */
import { PrismaClient, VatFilingKind, VatFilingStatus } from '@prisma/client';

const prisma = new PrismaClient();

const RESET_DATA = {
  status: VatFilingStatus.REVIEWING,
  confirmedAt: null,
  filedAt: null,
  filedByUserId: null,
  receiptNumber: null,
  omissionCheckCompletedAt: null,
  preparedAt: null,
  hometaxPayload: null,
  duplicateResolutions: null,
  salesTaxInvoiceSupply: 0,
  salesTaxInvoiceVat: 0,
  outputVatTotal: 0,
  purchaseInvoiceVat: 0,
  purchaseCardVat: 0,
  nonDeductibleVat: 0,
  inputVatDeductible: 0,
  primaryNetVat: 0,
  provisionalFilingPaidTax: 0,
  provisionalAssessmentTax: 0,
  otherSalesSupply: 0,
  otherSalesVat: 0,
  finalPayableVat: 0,
};

function resolveCurrentFilingKey(ref = new Date()) {
  const year = ref.getFullYear();
  const month = ref.getMonth() + 1;
  switch (month) {
    case 1:
      return `${year - 1}-H2-FINAL`;
    case 4:
      return `${year}-H1-PROVISIONAL`;
    case 7:
      return `${year}-H1-FINAL`;
    case 10:
      return `${year}-H2-PROVISIONAL`;
    default: {
      if (month >= 5 && month <= 9) return `${year}-H1-FINAL`;
      if (month >= 10) return `${year}-H2-PROVISIONAL`;
      return `${year - 1}-H2-FINAL`;
    }
  }
}

async function cleanupPaperInvoices(corporationId, periodStart, periodEnd) {
  const paperTxs = await prisma.transactionRaw.findMany({
    where: {
      corporationId,
      sourceType: 'PAPER_TAX_INVOICE',
      transactionDate: { gte: periodStart, lte: periodEnd },
    },
    select: { id: true, vendorId: true, merchantName: true, transactionDate: true },
  });

  const vendorIds = [...new Set(paperTxs.map((t) => t.vendorId).filter(Boolean))];

  if (paperTxs.length > 0) {
    const txIds = paperTxs.map((t) => t.id);
    await prisma.stateTransitionLog.deleteMany({
      where: { entityType: 'TRANSACTION_RAW', entityId: { in: txIds } },
    });
    const deleted = await prisma.transactionRaw.deleteMany({
      where: { id: { in: txIds } },
    });
    console.log(`✓ 종이계산서 거래 ${deleted.count}건 삭제`);
    for (const tx of paperTxs) {
      console.log(`  - ${tx.transactionDate.toISOString().slice(0, 10)} ${tx.merchantName}`);
    }
  } else {
    console.log('· 삭제할 종이계산서 거래 없음');
  }

  let removedVendors = 0;
  for (const vendorId of vendorIds) {
    const remaining = await prisma.transactionRaw.count({ where: { vendorId } });
    if (remaining === 0) {
      const apCount = await prisma.apPaymentEvent.count({ where: { vendorId } });
      const arCount = await prisma.arCollectionEvent.count({ where: { vendorId } });
      if (apCount === 0 && arCount === 0) {
        await prisma.vendor.delete({ where: { id: vendorId } });
        removedVendors += 1;
      }
    }
  }
  if (removedVendors > 0) {
    console.log(`✓ 미사용 거래처 ${removedVendors}건 삭제`);
  }
}

async function resetFiling(filing) {
  await cleanupPaperInvoices(
    filing.corporationId,
    filing.periodStart,
    filing.periodEnd,
  );

  const updated = await prisma.vatFiling.update({
    where: { id: filing.id },
    data: RESET_DATA,
  });

  console.log(`✓ ${updated.filingKey} — ${filing.status} → ${updated.status}`);
  console.log('  앱에서 부가세 화면 재진입 시 자동 집계됩니다.');
}

async function main() {
  const args = process.argv.slice(2);
  const needle = args.find((a) => !a.startsWith('--')) ?? 'Ssdd';
  const listOnly = args.includes('--list');
  const useCurrent = args.includes('--current');
  const filingKeyArg = args.find(
    (a) => !a.startsWith('--') && a !== needle && /-H\d-/.test(a),
  );

  const corp = await prisma.corporation.findFirst({
    where: { name: { contains: needle } },
    select: { id: true, name: true },
  });
  if (!corp) {
    console.error(`법인 없음: ${needle}`);
    process.exit(1);
  }

  const filings = await prisma.vatFiling.findMany({
    where: { corporationId: corp.id },
    orderBy: [{ taxYear: 'desc' }, { kind: 'asc' }],
  });

  if (filings.length === 0) {
    console.error('VatFiling 없음 — 앱에서 부가세 화면을 한 번 열어 주세요.');
    process.exit(1);
  }

  console.log(`법인: ${corp.name}\n`);
  for (const f of filings) {
    console.log(
      `  ${f.filingKey.padEnd(22)} ${f.status.padEnd(14)} ${f.periodStart.toISOString().slice(0, 10)} ~ ${f.periodEnd.toISOString().slice(0, 10)}`,
    );
  }
  console.log('');

  if (listOnly) {
    return;
  }

  const filingKey = filingKeyArg ?? (useCurrent ? resolveCurrentFilingKey() : null);

  if (filingKey) {
    const filing = filings.find((f) => f.filingKey === filingKey);
    if (!filing) {
      console.error(`filingKey 없음: ${filingKey}`);
      process.exit(1);
    }
    await resetFiling(filing);
    return;
  }

  const filed = filings.filter((f) => f.status === VatFilingStatus.FILED);
  if (filed.length === 0) {
    console.log('FILED 건 없음. --current 또는 filingKey 지정:');
    console.log('  node scripts/reset-vat-filing-for-smoke.mjs Ssdd 2026-H1-FINAL');
    return;
  }

  for (const filing of filed) {
    await resetFiling(filing);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
