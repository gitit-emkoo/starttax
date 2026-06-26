/**
 * KWCC 2024 H1 — 홈택스 매입·매출 세금계산서 엑셀 vs PDF 대조
 */
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';

const SALES_PATH =
  process.argv[2] ??
  'c:\\Users\\cns83\\Downloads\\매출전자세금계산서목록(2024.1~6월).xls';
const PURCHASE_PATH =
  process.argv[3] ??
  'c:\\Users\\cns83\\Downloads\\매입전자세금계산서목록(2024.1~6월).xls';

const PDF = {
  salesSupply: 10_230_000,
  salesVat: 1_023_000,
  purchaseSupply10: 5_524_975,
  purchaseVat10: 552_510,
};

function readRows(path) {
  const wb = XLSX.read(readFileSync(path), { type: 'buffer' });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });
}

function findHeaderRow(rows) {
  for (let i = 0; i < Math.min(20, rows.length); i++) {
    const line = rows[i].map((c) => String(c).trim()).join('|');
    if (
      (line.includes('작성일') || line.includes('일자')) &&
      (line.includes('합계') || line.includes('공급가') || line.includes('세액'))
    ) {
      return i;
    }
  }
  return rows.findIndex((r) =>
    r.some((c) => String(c).includes('작성일자') || String(c).includes('작성일')),
  );
}

function colIndex(header, candidates) {
  for (const name of candidates) {
    const idx = header.findIndex((c) => String(c).trim() === name);
    if (idx >= 0) return idx;
  }
  for (const name of candidates) {
    const idx = header.findIndex((c) => String(c).trim().includes(name));
    if (idx >= 0) return idx;
  }
  return -1;
}

function parseNum(v) {
  const n = Number(String(v ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : 0;
}

function summarize(path, label) {
  const rows = readRows(path);
  const hi = findHeaderRow(rows);
  if (hi < 0) {
    console.log(`\n[${label}] 헤더 못 찾음 — 첫 5행:`);
    rows.slice(0, 5).forEach((r, i) => console.log(`  ${i}:`, r.slice(0, 12)));
    return null;
  }

  const header = rows[hi].map((c) => String(c).trim());
  console.log(`\n[${label}] 헤더(row ${hi}):`, header.filter(Boolean).join(' | '));

  const dateCol = colIndex(header, ['작성일자', '작성일', '일자', '거래일']);
  const supplyCol = colIndex(header, [
    '공급가액',
    '공급가액합계',
    '공급가',
  ]);
  const vatCol = colIndex(header, ['세액', '부가세', '세액합계', '부가세액']);
  const totalCol = colIndex(header, ['합계금액', '합계', '총금액']);

  let supplySum = 0;
  let vatSum = 0;
  let totalSum = 0;
  let count = 0;
  let outOfPeriod = 0;

  for (let i = hi + 1; i < rows.length; i++) {
    const row = rows[i];
    if (!row || row.every((c) => !String(c).trim())) continue;

    const dateRaw = String(row[dateCol] ?? '').trim();
    if (!dateRaw || dateRaw === '합계' || dateRaw.includes('합계')) continue;

    let iso = '';
    const m1 = dateRaw.match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
    if (m1) {
      iso = `${m1[1]}-${m1[2].padStart(2, '0')}-${m1[3].padStart(2, '0')}`;
    } else if (/^\d{8}$/.test(dateRaw.replace(/\D/g, ''))) {
      const d = dateRaw.replace(/\D/g, '');
      iso = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    }

    if (iso && (iso < '2024-01-01' || iso > '2024-06-30')) {
      outOfPeriod++;
      continue;
    }

    let supply = supplyCol >= 0 ? parseNum(row[supplyCol]) : 0;
    let vat = vatCol >= 0 ? parseNum(row[vatCol]) : 0;
    const total = totalCol >= 0 ? parseNum(row[totalCol]) : 0;

    if (supply === 0 && vat === 0 && total > 0) {
      supply = Math.round(total / 1.1);
      vat = total - supply;
    }
    if (supply === 0 && vat === 0) continue;

    supplySum += supply;
    vatSum += vat;
    totalSum += total || supply + vat;
    count++;
  }

  return { count, supplySum, vatSum, totalSum, outOfPeriod, dateCol, supplyCol, vatCol };
}

function cmp(name, actual, expected) {
  const ok = actual === expected;
  const mark = ok ? '✓' : '✗';
  const diff = actual - expected;
  console.log(
    `  ${mark} ${name}: 엑셀 ${actual.toLocaleString()} vs PDF ${expected.toLocaleString()}${
      ok ? '' : ` (차이 ${diff.toLocaleString()})`
    }`,
  );
  return ok;
}

console.log('=== KWCC 2024 H1 홈택스 세금계산서 vs PDF ===');
console.log('매출:', SALES_PATH);
console.log('매입:', PURCHASE_PATH);

const sales = summarize(SALES_PATH, '매출');
const purchase = summarize(PURCHASE_PATH, '매입');

if (sales) {
  console.log(`\n[매출 집계] ${sales.count}건 (기간외 제외 ${sales.outOfPeriod}건)`);
  console.log(`  공급가 합: ${sales.supplySum.toLocaleString()}`);
  console.log(`  세액 합:   ${sales.vatSum.toLocaleString()}`);
}

if (purchase) {
  console.log(`\n[매입 집계] ${purchase.count}건 (기간외 제외 ${purchase.outOfPeriod}건)`);
  console.log(`  공급가 합: ${purchase.supplySum.toLocaleString()}`);
  console.log(`  세액 합:   ${purchase.vatSum.toLocaleString()}`);
}

console.log('\n--- PDF 신고서 (1)(10) 대조 ---');
let allOk = true;
if (sales) {
  allOk = cmp('(1) 매출 공급가', sales.supplySum, PDF.salesSupply) && allOk;
  allOk = cmp('(1) 매출 세액', sales.vatSum, PDF.salesVat) && allOk;
}
if (purchase) {
  allOk = cmp('(10) 매입 공급가', purchase.supplySum, PDF.purchaseSupply10) && allOk;
  allOk = cmp('(10) 매입 세액', purchase.vatSum, PDF.purchaseVat10) && allOk;
}

console.log(
  allOk
    ? '\n결론: 엑셀 합계 = PDF (1)(10) 일치 → 앱에 넣으면 동일 숫자 기대 가능'
    : '\n결론: 불일치 — 열 매핑·기간·수정신고 등 추가 확인 필요',
);
