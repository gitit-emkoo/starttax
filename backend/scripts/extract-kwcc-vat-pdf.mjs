import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pdf = require('pdf-parse');

const BASE =
  'c:\\Users\\cns83\\Downloads\\케이더블유씨씨_자료\\2024\\부가\\2024년 1기 확정';

async function main() {
  const files = readdirSync(BASE);
  const pdfName = files.find(
    (f) =>
      f.includes('신고서.pdf') &&
      !f.includes('수정') &&
      !f.includes('접수') &&
      !f.includes('납부'),
  );
  if (!pdfName) {
    console.error('신고서 PDF not found');
    process.exit(1);
  }
  const buf = readFileSync(join(BASE, pdfName));
  const data = await pdf(buf);
  console.log('PDF:', pdfName);
  console.log('pages:', data.numpages);
  console.log('\n--- TEXT (first 8000 chars) ---\n');
  console.log(data.text.slice(0, 8000));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
