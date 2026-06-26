import { VatFilingKind } from '@prisma/client';

/** docs/30 §2-4 — 직전 과세기간 공급가액 1.5억 미만 → 예정고지 */
export const VAT_PROVISIONAL_ASSESSMENT_SUPPLY_THRESHOLD = 150_000_000n;

export type VatFilingPeriodDefinition = {
  kind: VatFilingKind;
  taxYear: number;
  filingKey: string;
  displayLabel: string;
  /** 과세기간 월 표기 — 예: 1~6월 */
  periodRangeLabel: string;
  /** 신고 시기 안내 — 예: 1~6월분 · 7월 확정 신고 */
  filingDueGuide: string;
  periodStart: string;
  periodEnd: string;
  dueDate: string;
};

function padDate(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function halfLabel(kind: VatFilingKind): string {
  return kind.endsWith('_H1') ? '제1기' : '제2기';
}

function seasonLabel(kind: VatFilingKind): string {
  return kind.startsWith('PROVISIONAL_') ? '예정' : '확정';
}

/** ISO date → 과세기간 월 표기 (같은 연도: 1~6월) */
export function formatVatPeriodRangeLabel(
  periodStart: string,
  periodEnd: string,
): string {
  const startYear = periodStart.slice(0, 4);
  const endYear = periodEnd.slice(0, 4);
  const startMonth = Number(periodStart.slice(5, 7));
  const endMonth = Number(periodEnd.slice(5, 7));

  if (startYear === endYear) {
    return startMonth === endMonth
      ? `${startMonth}월`
      : `${startMonth}~${endMonth}월`;
  }

  return `${periodStart.slice(0, 7)}~${periodEnd.slice(0, 7)}`;
}

/** 실무 안내 — 과세기간 vs 신고 시기 구분 (docs/30 §2-1) */
export function buildVatFilingDueGuide(kind: VatFilingKind): string {
  switch (kind) {
    case VatFilingKind.PROVISIONAL_H1:
      return '1~3월분 · 4월 예정 신고';
    case VatFilingKind.FINAL_H1:
      return '1~6월분 · 7월 확정 신고';
    case VatFilingKind.PROVISIONAL_H2:
      return '7~9월분 · 10월 예정 신고';
    case VatFilingKind.FINAL_H2:
      return '7~12월분 · 1월 확정 신고';
    default: {
      const _exhaustive: never = kind;
      throw new Error(`Unknown VatFilingKind: ${_exhaustive}`);
    }
  }
}

export function formatVatDueDateLabel(dueDate: string): string {
  const month = Number(dueDate.slice(5, 7));
  const day = Number(dueDate.slice(8, 10));
  return `${month}월 ${day}일`;
}

export function buildFilingKey(taxYear: number, kind: VatFilingKind): string {
  const half = kind.endsWith('_H1') ? 'H1' : 'H2';
  const season = kind.startsWith('PROVISIONAL_') ? 'PROVISIONAL' : 'FINAL';
  return `${taxYear}-${half}-${season}`;
}

/**
 * docs/30 §2-1, §2-5 — 법정 과세대상기간·신고기한 (법정일, 연장 전).
 */
export function getVatFilingPeriodDefinition(
  kind: VatFilingKind,
  taxYear: number,
): VatFilingPeriodDefinition {
  let periodStart: string;
  let periodEnd: string;
  let dueDate: string;

  switch (kind) {
    case VatFilingKind.PROVISIONAL_H1:
      periodStart = padDate(taxYear, 1, 1);
      periodEnd = padDate(taxYear, 3, 31);
      dueDate = padDate(taxYear, 4, 25);
      break;
    case VatFilingKind.FINAL_H1:
      periodStart = padDate(taxYear, 1, 1);
      periodEnd = padDate(taxYear, 6, 30);
      dueDate = padDate(taxYear, 7, 25);
      break;
    case VatFilingKind.PROVISIONAL_H2:
      periodStart = padDate(taxYear, 7, 1);
      periodEnd = padDate(taxYear, 9, 30);
      dueDate = padDate(taxYear, 10, 25);
      break;
    case VatFilingKind.FINAL_H2:
      periodStart = padDate(taxYear, 7, 1);
      periodEnd = padDate(taxYear, 12, 31);
      dueDate = padDate(taxYear + 1, 1, 25);
      break;
    default: {
      const _exhaustive: never = kind;
      throw new Error(`Unknown VatFilingKind: ${_exhaustive}`);
    }
  }

  const filingKey = buildFilingKey(taxYear, kind);
  const periodRangeLabel = formatVatPeriodRangeLabel(periodStart, periodEnd);
  const filingDueGuide = buildVatFilingDueGuide(kind);
  const displayLabel = `${taxYear}년 ${halfLabel(kind)} ${seasonLabel(kind)} (과세 ${periodRangeLabel})`;

  return {
    kind,
    taxYear,
    filingKey,
    displayLabel,
    periodRangeLabel,
    filingDueGuide,
    periodStart,
    periodEnd,
    dueDate,
  };
}

/**
 * 홈 신고 카드 노출 월(1·4·7·10) 기준 이번 시즌 신고 종류.
 * 1월 → 전년도 FINAL_H2, 4월 → 당해 PROVISIONAL_H1, …
 */
export function resolveSeasonVatFiling(
  referenceDate: Date = new Date(),
): VatFilingPeriodDefinition {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth() + 1;

  switch (month) {
    case 1:
      return getVatFilingPeriodDefinition(VatFilingKind.FINAL_H2, year - 1);
    case 4:
      return getVatFilingPeriodDefinition(VatFilingKind.PROVISIONAL_H1, year);
    case 7:
      return getVatFilingPeriodDefinition(VatFilingKind.FINAL_H1, year);
    case 10:
      return getVatFilingPeriodDefinition(VatFilingKind.PROVISIONAL_H2, year);
    default:
      return resolveNearestOpenFiling(referenceDate);
  }
}

/**
 * 비시즌 월: 신고기한이 가장 가까운 미래(또는 30일 이내 경과) 건 반환.
 */
export function resolveNearestOpenFiling(
  referenceDate: Date = new Date(),
): VatFilingPeriodDefinition {
  const year = referenceDate.getFullYear();
  const candidates: VatFilingPeriodDefinition[] = [
    getVatFilingPeriodDefinition(VatFilingKind.PROVISIONAL_H1, year - 1),
    getVatFilingPeriodDefinition(VatFilingKind.FINAL_H1, year - 1),
    getVatFilingPeriodDefinition(VatFilingKind.PROVISIONAL_H2, year - 1),
    getVatFilingPeriodDefinition(VatFilingKind.FINAL_H2, year - 1),
    getVatFilingPeriodDefinition(VatFilingKind.PROVISIONAL_H1, year),
    getVatFilingPeriodDefinition(VatFilingKind.FINAL_H1, year),
    getVatFilingPeriodDefinition(VatFilingKind.PROVISIONAL_H2, year),
    getVatFilingPeriodDefinition(VatFilingKind.FINAL_H2, year),
  ];

  const refMs = referenceDate.getTime();
  const withDistance = candidates.map((c) => {
    const dueMs = new Date(c.dueDate).getTime();
    return { c, dueMs, delta: Math.abs(dueMs - refMs) };
  });

  withDistance.sort((a, b) => a.delta - b.delta);
  return withDistance[0]!.c;
}

export function parseDateOnly(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

/** 신규 법인: 개업일 이전 거래는 신고기간에서 제외 (docs/30 §2-3) */
export function clampPeriodStartForBusinessOpened(
  periodStart: string,
  businessOpenedAt: Date | null | undefined,
): string {
  if (!businessOpenedAt) {
    return periodStart;
  }
  const opened = businessOpenedAt.toISOString().slice(0, 10);
  return opened > periodStart ? opened : periodStart;
}

export function isProvisionalKind(kind: VatFilingKind): boolean {
  return (
    kind === VatFilingKind.PROVISIONAL_H1 ||
    kind === VatFilingKind.PROVISIONAL_H2
  );
}

export function isFinalKind(kind: VatFilingKind): boolean {
  return kind === VatFilingKind.FINAL_H1 || kind === VatFilingKind.FINAL_H2;
}

/** 확정 신고 시 차감 대상 예정 신고 종류 (docs/30 §3-2) */
export function pairedProvisionalKind(
  kind: VatFilingKind,
): VatFilingKind | null {
  switch (kind) {
    case VatFilingKind.FINAL_H1:
      return VatFilingKind.PROVISIONAL_H1;
    case VatFilingKind.FINAL_H2:
      return VatFilingKind.PROVISIONAL_H2;
    default:
      return null;
  }
}

/** 신고대상기간에 포함되는 귀속월 목록 (양끝 포함) */
export function enumerateMonthsInPeriod(
  periodStart: string,
  periodEnd: string,
): Array<{ year: number; month: number }> {
  const [sy, sm] = periodStart.split('-').map(Number);
  const [ey, em] = periodEnd.split('-').map(Number);
  const months: Array<{ year: number; month: number }> = [];
  let year = sy!;
  let month = sm!;

  while (year < ey! || (year === ey! && month <= em!)) {
    months.push({ year, month });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  return months;
}
