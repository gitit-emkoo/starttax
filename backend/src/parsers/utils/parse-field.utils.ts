import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';
import { HttpStatus } from '@nestjs/common';

export function parseDateValue(raw: unknown): Date | null {
  if (raw == null || raw === '') return null;
  const s = String(raw).replace(/\s+/g, ' ').trim();

  const korean = s.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/);
  if (korean) {
    const d = new Date(
      Number(korean[1]),
      Number(korean[2]) - 1,
      Number(korean[3]),
    );
    if (!Number.isNaN(d.getTime())) return d;
  }

  const datetime = s.match(
    /^(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/,
  );
  if (datetime) {
    const y = Number(datetime[1]);
    const m = Number(datetime[2]) - 1;
    const d = Number(datetime[3]);
    const hh = Number(datetime[4] ?? 0);
    const mm = Number(datetime[5] ?? 0);
    const ss = Number(datetime[6] ?? 0);
    const parsed = new Date(y, m, d, hh, mm, ss);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }

  const normalized = s.replace(/\./g, '-').replace(/\//g, '-');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

export function parseAmountValue(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  const n = Number(
    String(raw).replace(/,/g, '').replace(/원/g, '').trim(),
  );
  if (Number.isNaN(n)) return null;
  return n;
}

/** 각 그룹 중 하나의 컬럼이라도 있어야 함 */
export function requireColumnGroups(
  headers: string[],
  groups: string[][],
): void {
  const missing = groups.filter(
    (candidates) => findColumnIndex(headers, candidates) < 0,
  );
  if (missing.length > 0) {
    throw new AppException(
      ErrorCodes.FILE_PARSE_FAILED,
      '파일을 읽을 수 없습니다. 앱에서 안내한 방식으로 다시 다운로드해 업로드해주세요.',
      HttpStatus.BAD_REQUEST,
      { missingColumnGroups: missing },
    );
  }
}

/** 카드사 엑셀처럼 상단에 제목 행이 있을 때 실제 헤더 행 탐색 */
export function findHeaderRowIndex(
  table: string[][],
  groups: string[][],
  maxScanRows = 30,
): number {
  const limit = Math.min(table.length, maxScanRows);
  for (let i = 0; i < limit; i++) {
    const headers = table[i].map((c) => String(c));
    const missing = groups.filter(
      (candidates) => findColumnIndex(headers, candidates) < 0,
    );
    if (missing.length === 0) {
      return i;
    }
  }
  return -1;
}

export function findColumnIndex(headers: string[], candidates: string[]): number {
  const normalize = (v: string) =>
    v
      .toLowerCase()
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, '')
      .replace(/[^0-9a-z가-힣]/g, '')
      .trim();
  const lower = headers.map((h) => normalize(h));
  for (const candidate of candidates) {
    const idx = lower.findIndex((h) => h.includes(normalize(candidate)));
    if (idx >= 0) return idx;
  }
  return -1;
}

export function derivePeriodKey(dates: Date[]): string | null {
  if (dates.length === 0) return null;
  const sorted = [...dates].sort((a, b) => a.getTime() - b.getTime());
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  const minKey = fmt(min);
  const maxKey = fmt(max);
  return minKey === maxKey ? minKey : `${minKey}~${maxKey}`;
}
