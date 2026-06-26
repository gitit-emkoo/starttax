/**
 * Ssdd 부가세 종이계산서(매입·매출) + FILED 후 데이터 검증
 * Usage: node scripts/audit-ssdd-vat-paper-invoice.mjs [corporationNameContains]
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

function iso(d) {
  if (!d) return null;
  return d.toISOString().slice(0, 10);
}

function money(v) {
  if (v == null) return '0';
  return String(Math.round(Number(v)));
}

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

  console.log(`\n=== ${corp.name} (${corp.id}) ===\n`);

  const filing = await prisma.vatFiling.findFirst({
    where: { corporationId: corp.id, filingKey: '2026-H1-FINAL' },
  });
  if (!filing) {
    console.error('2026-H1-FINAL VatFiling 없음');
    process.exit(1);
  }

  console.log('--- VatFiling ---');
  console.log(`status: ${filing.status}`);
  console.log(`period: ${iso(filing.periodStart)} ~ ${iso(filing.periodEnd)}`);
  console.log(`filedAt: ${filing.filedAt?.toISOString() ?? 'null'}`);
  console.log(`purchaseInvoiceVat: ${money(filing.purchaseInvoiceVat)}`);
  console.log(`salesTaxInvoiceVat: ${money(filing.salesTaxInvoiceVat)}`);
  console.log(`outputVatTotal: ${money(filing.outputVatTotal)}`);
  console.log(`inputVatDeductible: ${money(filing.inputVatDeductible)}`);
  console.log(`primaryNetVat: ${money(filing.primaryNetVat)}`);

  const paperTx = await prisma.transactionRaw.findMany({
    where: {
      corporationId: corp.id,
      sourceType: 'PAPER_TAX_INVOICE',
      transactionDate: {
        gte: filing.periodStart,
        lte: filing.periodEnd,
      },
    },
    include: {
      vendor: { select: { id: true, businessNumber: true, tradeName: true } },
      journalEntry: {
        include: {
          lines: { orderBy: { lineOrder: 'asc' } },
        },
      },
    },
    orderBy: { transactionDate: 'asc' },
  });

  console.log(`\n--- PAPER_TAX_INVOICE (${paperTx.length}건) ---`);
  if (paperTx.length === 0) {
    console.log('⚠ 기간 내 종이계산서 거래 없음');
  }

  let purchaseVatSum = 0;
  let salesVatSum = 0;

  for (const tx of paperTx) {
    const vat = money(tx.vatAmount);
    const supply = money(Number(tx.amount) - Number(tx.vatAmount ?? 0));
    console.log(`\n[${tx.id}]`);
    console.log(`  date: ${iso(tx.transactionDate)}`);
    console.log(`  merchant: ${tx.merchantName}`);
    console.log(`  processingKind: ${tx.processingKind}`);
    console.log(`  status: ${tx.status}`);
    console.log(`  account: ${tx.accountTitle} / ${tx.subAccountTitle}`);
    console.log(`  vatStatus: ${tx.vatStatus}`);
    console.log(`  supply: ${supply} | vat: ${vat} | total: ${money(tx.amount)}`);
    console.log(
      `  vendor: ${tx.vendor?.tradeName ?? '-'} (${tx.vendor?.businessNumber ?? '-'})`,
    );

    if (tx.processingKind === 'AP_OCCURRENCE') purchaseVatSum += Number(vat);
    if (tx.processingKind === 'AR_OCCURRENCE') salesVatSum += Number(vat);

    const je = tx.journalEntry;
    if (!je) {
      console.log('  ⚠ 전표 없음');
      continue;
    }
    console.log(`  journal: ${je.id} status=${je.status} entryDate=${iso(je.entryDate)}`);
    for (const line of je.lines) {
      console.log(
        `    L${line.lineOrder} ${line.side} ${line.accountTitle}/${line.subAccountTitle ?? ''} ${money(line.amount)}`,
      );
    }

    const entryDateOk = iso(je.entryDate) === iso(tx.transactionDate);
    if (!entryDateOk) {
      console.log(
        `  ⚠ 전표일자(${iso(je.entryDate)}) ≠ 거래일자(${iso(tx.transactionDate)})`,
      );
    }
    if (tx.status !== 'ACCOUNTING_CONFIRMED') {
      console.log(`  ⚠ 거래 미확정: ${tx.status}`);
    }
    if (je.status !== 'CONFIRMED') {
      console.log(`  ⚠ 전표 미확정: ${je.status}`);
    }
  }

  console.log('\n--- 집계 대조 (종이계산서만) ---');
  console.log(`매입(AR/AP) paper 매입 VAT 합: ${purchaseVatSum}`);
  console.log(`매출 paper VAT 합: ${salesVatSum}`);

  const vendors = await prisma.vendor.findMany({
    where: {
      corporationId: corp.id,
      transactions: {
        some: {
          sourceType: 'PAPER_TAX_INVOICE',
          transactionDate: { gte: filing.periodStart, lte: filing.periodEnd },
        },
      },
    },
    select: {
      businessNumber: true,
      tradeName: true,
      source: true,
      _count: { select: { transactions: true } },
    },
  });

  console.log(`\n--- 연결 거래처 (${vendors.length}건) ---`);
  for (const v of vendors) {
    console.log(
      `  ${v.tradeName} | ${v.businessNumber} | source=${v.source} | txCount=${v._count.transactions}`,
    );
  }

  const allConfirmedInPeriod = await prisma.transactionRaw.count({
    where: {
      corporationId: corp.id,
      transactionDate: { gte: filing.periodStart, lte: filing.periodEnd },
      status: { not: 'ACCOUNTING_CONFIRMED' },
    },
  });

  console.log('\n--- 기간 내 미확정 거래 ---');
  console.log(allConfirmedInPeriod === 0 ? '✓ 0건' : `⚠ ${allConfirmedInPeriod}건`);

  console.log('\n--- 요약 ---');
  const ok =
    filing.status === 'FILED' &&
    paperTx.length >= 2 &&
    paperTx.every(
      (t) =>
        t.status === 'ACCOUNTING_CONFIRMED' &&
        t.journalEntry?.status === 'CONFIRMED' &&
        iso(t.journalEntry.entryDate) === iso(t.transactionDate) &&
        t.vendorId,
    );
  console.log(ok ? '✓ 종이계산서·전표·거래처 정상으로 보입니다.' : '⚠ 확인 필요 항목 있음 (위 로그 참고)');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
