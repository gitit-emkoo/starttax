import { parse } from 'csv-parse/sync';

export function parseCsvTable(buffer: Buffer): string[][] {
  const text = buffer.toString('utf-8').replace(/^\uFEFF/, '');
  const records = parse(text, {
    relax_column_count: true,
    skip_empty_lines: true,
    trim: true,
  }) as string[][];
  if (records.length === 0) {
    return [];
  }
  return records;
}
