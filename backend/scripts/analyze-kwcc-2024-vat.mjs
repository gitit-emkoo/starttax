/**
 * KWCC 2024 1기 확정 자료 간접 대조 (30-9 exploratory)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as XLSX from 'xlsx';

const BASE =
  process.argv[2] ??
  'c:\\Users\\cns83\\Downloads\\케이더블유씨씨_자료\\2024\\부가\\2024년 1기 확정';

function findFile(matcher) {
  const files = readdirSync(BASE);
  return files.find(matcher);
}

function readExcel(path) {
  const buf = readFileSync(path);
  const wb = XLSX.read(buf, { type: 'buffer' });
  const sheets = {};
  for (const name of wb.SheetNames) {
    sheets[name] = XLSX.utils.sheet_to_json(wb.Sheets[name], {
      header: 1,
      defval: '',
      raw: false,
    });
  }
  return sheets;
}

function extractPdfNumbers(pdfPath) {
  const buf = readFileSync(pdfPath);
  const text = buf.toString('latin1');
  // PDF text streams often contain Korean in UTF-16 or broken encoding; also hunt digit patterns
  const utf16 = buf.toString('utf16le');
  const combined = text + '\n' + utf16;

  const digitRuns = [...combined.matchAll(/[\d,]{4,}/g)].map((m) =>
    m[0].replace(/,/g, ''),
  );

  // Look for form 21 line markers
  const markers = [
    '세금계산서',
    '일반매입',
    '공제매입',
    '납부',
    '환급',
    '매출세액',
    '매입세액',
  ];
  const hits = markers.filter((m) => combined.includes(m) || text.includes(m));

  return { digitRuns: [...new Set(digitRuns)].slice(0, 80), hits, size: buf.length };
}

function summarizeSheet(rows, label) {
  console.log(`\n--- ${label} ---`);
  console.log(`rows: ${rows.length}`);
  if (rows.length === 0) return;
  for (let i = 0; i < Math.min(8, rows.length); i++) {
    console.log(`  [${i}]`, JSON.stringify(rows[i]).slice(0, 200));
  }
}

function sumNumericColumn(rows, colIdx) {
  let sum = 0;
  let count = 0;
  for (let i = 1; i < rows.length; i++) {
    const raw = String(rows[i][colIdx] ?? '').replace(/,/g, '').trim();
    const n = Number(raw);
    if (Number.isFinite(n) && n !== 0) {
      sum += n;
      count++;
    }
  }
  return { sum, count };
}

function main() {
  console.log('BASE:', BASE);
  const files = readdirSync(BASE);
  console.log('files:', files.join('\n  '));

  const pdfName = files.find(
    (f) => f.includes('신고서') && f.endsWith('.pdf') && !f.includes('접수') && !f.includes('납부'),
  ) ?? files.find((f) => f.includes('신고서') && f.endsWith('.pdf'));
  const cardName = files.find((f) => f.includes('카드') && f.endsWith('.xlsx'));
  const hometaxName = files.find((f) => f.includes('04-06') || f.includes('거래내역'));
  const bankName = files.find((f) => f.includes('통장') && (f.endsWith('.xls') || f.endsWith('.xlsx')));

  if (pdfName) {
    const pdfPath = join(BASE, pdfName);
    console.log('\n=== PDF:', pdfName, '===');
    const pdf = extractPdfNumbers(pdfPath);
    console.log('marker hits:', pdf.hits);
    console.log('sample digit runs:', pdf.digitRuns.slice(0, 40).join(', '));
  }

  if (hometaxName) {
    const sheets = readExcel(join(BASE, hometaxName));
    for (const [name, rows] of Object.entries(sheets)) {
      summarizeSheet(rows, `HOMETAX xlsx sheet: ${name}`);
    }
  }

  if (cardName) {
    const sheets = readExcel(join(BASE, cardName));
    for (const [name, rows] of Object.entries(sheets)) {
      summarizeSheet(rows, `CARD xlsx sheet: ${name}`);
    }
  }

  if (bankName) {
    const sheets = readExcel(join(BASE, bankName));
    for (const [name, rows] of Object.entries(sheets)) {
      summarizeSheet(rows, `BANK xls sheet: ${name}`);
    }
  }
}

main();
