import {
  MIN_TAXABLE_AMOUNT as MIN_2024,
  TAX_TABLE_ROWS as ROWS_2024,
  TAX_TABLE_VERSION as VERSION_2024,
  type TaxBracketRow,
} from './tax-table-2024-03.data';
import {
  MIN_TAXABLE_AMOUNT as MIN_2026,
  TAX_TABLE_ROWS as ROWS_2026,
  TAX_TABLE_VERSION as VERSION_2026,
} from './tax-table-2026-03.data';

export { MIN_TAXABLE_AMOUNT } from './tax-table-2024-03.data';
export type { TaxBracketRow };

export type TaxTableBundle = {
  version: string;
  rows: readonly TaxBracketRow[];
  minTaxableAmount: number;
};

const TABLE_2024: TaxTableBundle = {
  version: VERSION_2024,
  rows: ROWS_2024,
  minTaxableAmount: MIN_2024,
};

const TABLE_2026: TaxTableBundle = {
  version: VERSION_2026,
  rows: ROWS_2026,
  minTaxableAmount: MIN_2026,
};

/** 귀속연월 기준 국세청 간이세액표 버전 선택 */
export function resolveTaxTable(
  attributionYear: number,
  attributionMonth: number,
): TaxTableBundle {
  if (attributionYear > 2026 || (attributionYear === 2026 && attributionMonth >= 3)) {
    return TABLE_2026;
  }
  return TABLE_2024;
}

function clampFamilyColumn(count: number): number {
  return Math.min(11, Math.max(1, Math.floor(count)));
}

/** 월급여(원) · 공제대상가족 수 → 표상 소득세 */
export function lookupBaseTaxFromTable(
  taxableSalary: number,
  familyCount: number,
  table: TaxTableBundle,
): number {
  const normalized = Math.floor(taxableSalary);
  if (normalized < table.minTaxableAmount) {
    return 0;
  }

  const thousands = Math.floor(normalized / 1000);
  const column = clampFamilyColumn(familyCount) + 1; // [min, max, tax1..tax11]

  for (const row of table.rows) {
    const [minThousands, maxThousands] = row;
    if (thousands >= minThousands && thousands < maxThousands) {
      return row[column] ?? 0;
    }
  }

  const last = table.rows[table.rows.length - 1]!;
  if (thousands >= last[0]) {
    return last[column] ?? 0;
  }

  return 0;
}
