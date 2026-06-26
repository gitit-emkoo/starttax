/**
 * KWCC 2024 1기 확정 — PDF vs 제공 엑셀 간접 대조
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import * as XLSX from 'xlsx';

const require = createRequire(import.meta.url);
const pdf = require('pdf-parse');

const BASE =
  process.argv[2] ??
  'c:\\Users\\cns83\\Downloads\\케이더블유씨씨_자료\\2024\\부가\\2024년 1기 확정';

/** 2024 H1 확정 신고서 PDF — 앱 MVP 대조 칸 (docs/30 §14-3) */
const PDF_MVP = {
  '(1) 세금계산서 매출 VAT': 1_023_000,
  '(10) 일반매입 VAT': 552_510,
  '(11) 고정자산 VAT — 앱 MVP 밖': 370_000,
  '(14→15) 카드 등 공제 VAT': 111_987,
  '㉮ output (1)만': 1_023_000,
  '㉯ input deductible': 1_034_497,
  '㉰ primaryNet': 337_126,
  '(22) 예정고지': 871_000,
  '(27) 납부(환급)': -533_874,
};

function sumCardVatFromDomesticSheet(rows) {
  if (!rows?.length) return { count: 0, vatSum: 0 };
  const headerIdx = rows.findIndex((r) => String(r[0] ?? '').includes('승인일'));
  if (headerIdx < 0) return { count: 0, vatSum: 0 };
  const header = rows[headerIdx];
  const vatCol = header.findIndex((c) => String(c).trim() === '부가세');
  const dateCol = 0;
  let vatSum = 0;
  let count = 0;
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const row = rows[i];
    const dateRaw = String(row[dateCol] ?? '').trim();
    if (!dateRaw.startsWith('2024.')) continue;
    const month = Number(dateRaw.slice(5, 7));
    if (month < 1 || month > 6) continue;
    const vat = Number(String(row[vatCol] ?? '0').replace(/,/g, '')) || 0;
    if (vat === 0) continue;
    vatSum += vat;
    count++;
  }
  return { count, vatSum };
}

function readSheets(filePath) {
  const wb = XLSX.read(readFileSync(filePath), { type: 'buffer' });
  const out = {};
  for (const name of wb.SheetNames) {
    out[name] = XLSX.utils.sheet_to_json(wb.Sheets[name], {
      header: 1,
      defval: '',
      raw: false,
    });
  }
  return out;
}

async function main() {
  console.log('=== KWCC 2024 1기 확정 — 간접 대조 ===\n');

  const files = readdirSync(BASE);
  const pdfName = files.find(
    (f) =>
      f.includes('신고서.pdf') &&
      !f.includes('수정') &&
      !f.includes('접수') &&
      !f.includes('납부'),
  );
  if (pdfName) {
    const data = await pdf(readFileSync(join(BASE, pdfName)));
    console.log('PDF:', pdfName, `(${data.numpages}p)`);
  }

  console.log('\n[PDF] 앱 MVP가 안내하는 칸');
  for (const [k, v] of Object.entries(PDF_MVP)) {
    console.log(`  ${k}: ${v.toLocaleString()}원`);
  }

  let cardVatRaw = 0;
  let cardLines = 0;
  for (const fileName of files.filter((f) => f.endsWith('.xlsx'))) {
    const sheets = readSheets(join(BASE, fileName));
    for (const [sheetName, rows] of Object.entries(sheets)) {
      if (!sheetName.includes('국내승인')) continue;
      const { count, vatSum } = sumCardVatFromDomesticSheet(rows);
      if (count > 0) {
        console.log(`\n[엑셀] ${fileName} / ${sheetName}`);
        console.log(`  1~6월 부가세>0 건수: ${count}, VAT 합: ${vatSum.toLocaleString()}원`);
        cardVatRaw += vatSum;
        cardLines += count;
      }
    }
  }

  console.log(`\n[비교] 카드 국내승인 VAT 합계: ${cardVatRaw.toLocaleString()}원`);
  console.log(`[PDF]  (15) 그밖의공제매입: ${PDF_MVP['(14→15) 카드 등 공제 VAT'].toLocaleString()}원`);
  const cardDiff = cardVatRaw - PDF_MVP['(14→15) 카드 등 공제 VAT'];
  console.log(
    cardDiff === 0
      ? '  → 원시 합계 일치 (앱은 공제/불공제 분류 후 (15)에 반영)'
      : `  → 차이 ${cardDiff.toLocaleString()}원 (카드사 엑셀 ≠ 수령명세서 집계·불공제 제외 등)`,
  );

  console.log('\n[한계] 이번 폴더만으로 앱 E2E 재현');
  console.log('  ✗ 매입·매출 세금계산서 HOMETAX 엑셀 없음 → (1)(10) 재현 불가');
  console.log('  △ 카드 KB 국내승인내역 → CARD_CSV 업로드 후 (15) 근사 가능');
  console.log('  ✗ 통장 — VAT 집계 제외 (정산 레일)');
  console.log('  ✗ SSF/무신사 온라인매출 — (3)(4) 홈택스 확인 (앱 ㉮=(1)만)');
  console.log('  ✗ (11) 고정자산 37만 VAT — 앱 MVP payload 미포함');

  console.log('\n[결론]');
  console.log('  · PDF 숫자 ↔ 앱 hometaxPayload 칸 정의는 docs/30과 일치 (T-VAT08로 검증됨)');
  console.log('  · 이 자료로는 「앱이 KWCC와 같은 숫자를 낸다」까지는 세금계산서 원본 필요');
  console.log('  · 간접 확인: PDF=(정답), 카드엑셀=(15) 부분 교차, 나머지=HOMETAX 엑셀 추가 필요');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
