/**
 * docs/30 §14-4 · §15-5 — VAT 자동 테스트(30-8) 일괄 실행
 * Usage: node scripts/verify-vat-reconciliation.mjs
 */
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '..');

const patterns = [
  'vat-bucket-aggregate',
  'vat-cross-proof-duplicate',
  'vat-confirm-guard',
  'vat-filing-guard',
  'vat-filing-period',
  'vat-filing-summary',
  'vat-filing.service',
  'vat-eligibility.service',
  'vat-hometax-payload',
  'vat-hometax-reconciliation',
  'vat-kwcc-2024-h1',
  'vat-kwcc-2024-h2',
  'vat-provisional-assessment-mode',
  'vat-provisional-assessment',
  'vat-other-sales',
  'vat-fixed-asset',
  'vat-self-purchase',
  'vat-hometax-card-sales',
  'hometax-card-sales.parser',
].join('|');

console.log('=== VAT 30-8 verify (docs/30 §15) ===\n');

try {
  execSync(`npm test -- --testPathPattern="${patterns}" --passWithNoTests`, {
    cwd: backendRoot,
    stdio: 'inherit',
    env: process.env,
  });
  console.log('\n✓ VAT 30-8 checks passed');
} catch {
  console.error('\n✗ VAT 30-8 checks failed');
  process.exit(1);
}
