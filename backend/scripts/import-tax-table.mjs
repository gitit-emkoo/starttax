/**
 * 국세청 근로소득간이세액표 엑셀 → TypeScript data 파일 생성.
 *
 * Usage: node scripts/import-tax-table.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..');
const dataDir = path.join(backendRoot, 'data', 'nts-tax-tables');
const outDir = path.join(backendRoot, 'src', 'payroll', 'simplified-tax');

const SOURCES = [
  {
    xlsx: '2024-03-01_to_2026-02-28.xlsx',
    version: '2024-03-01',
    outfile: 'tax-table-2024-03.data.ts',
    effectiveFrom: '2024-03-01',
    effectiveTo: '2026-02-28',
  },
  {
    xlsx: '2026-03-01-after.xlsx',
    version: '2026-03-01',
    outfile: 'tax-table-2026-03.data.ts',
    effectiveFrom: '2026-03-01',
    effectiveTo: null,
  },
];

function parseTaxRows(xlsxPath) {
  const wb = XLSX.readFile(xlsxPath);
  const sheet = wb.Sheets['근로소득간이세액표'];
  if (!sheet) {
    throw new Error(`시트 "근로소득간이세액표" 없음: ${xlsxPath}`);
  }

  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  const brackets = [];

  for (let i = 4; i < rows.length; i += 1) {
    const row = rows[i];
    const minThousands = row[0];
    const maxThousands = row[1];
    if (typeof minThousands !== 'number' || typeof maxThousands !== 'number') {
      continue;
    }

    const taxes = [];
    for (let c = 2; c <= 12; c += 1) {
      const cell = row[c];
      taxes.push(cell === '-' || cell === '' ? 0 : Number(cell));
    }

    brackets.push([minThousands, maxThousands, ...taxes]);
  }

  if (brackets.length === 0) {
    throw new Error(`유효한 구간 없음: ${xlsxPath}`);
  }

  return brackets;
}

function formatBracketRow(row) {
  return `  [${row.join(', ')}],`;
}

function generateTs({ version, effectiveFrom, effectiveTo, brackets, sourceFile }) {
  const effectiveToLine = effectiveTo
    ? ` * 적용: ${effectiveFrom} ~ ${effectiveTo}`
    : ` * 적용: ${effectiveFrom} 이후`;

  const body = brackets.map(formatBracketRow).join('\n');

  return `/**
 * 국세청 근로소득 간이세액표 (자동 생성 — scripts/import-tax-table.mjs)
 * 원본: backend/data/nts-tax-tables/${sourceFile}
${effectiveToLine}
 */

export const TAX_TABLE_VERSION = '${version}' as const;

/** 과세급여 1,060,000원 미만은 원천징수 0 (표 상 '-' 구간) */
export const MIN_TAXABLE_AMOUNT = 1_060_000;

/** [이상천원, 미만천원, 가족1..11 세액(원)] */
export type TaxBracketRow = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export const TAX_TABLE_ROWS: readonly TaxBracketRow[] = [
${body}
];
`;
}

function main() {
  for (const source of SOURCES) {
    const xlsxPath = path.join(dataDir, source.xlsx);
    if (!fs.existsSync(xlsxPath)) {
      throw new Error(`엑셀 없음: ${xlsxPath}`);
    }

    const brackets = parseTaxRows(xlsxPath);
    const ts = generateTs({
      version: source.version,
      effectiveFrom: source.effectiveFrom,
      effectiveTo: source.effectiveTo,
      brackets,
      sourceFile: source.xlsx,
    });

    const outPath = path.join(outDir, source.outfile);
    fs.writeFileSync(outPath, ts, 'utf8');
    console.log(`✓ ${source.outfile} (${brackets.length}구간)`);
  }
}

main();
