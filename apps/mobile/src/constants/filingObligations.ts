/** docs/02 §5 — 이번 달 신고 섹션 (해당 월에만 노출) */

export type FilingObligationId =
  | 'withholding'
  | 'vat'
  | 'payroll_statement'
  | 'annual_payroll';

export type FilingObligationDef = {
  id: FilingObligationId;
  title: string;
  subtitle: string;
  /** 해당 월(1~12)에만 홈에 노출. 비우면 매월 */
  visibleMonths?: number[];
  route: string;
  enabled: boolean;
};

export const FILING_OBLIGATIONS: FilingObligationDef[] = [
  {
    id: 'withholding',
    title: '원천세 신고',
    subtitle: '급여·원천징수 — 홈택스 입력값 안내',
    route: '/filing/withholding',
    enabled: true,
  },
  {
    id: 'vat',
    title: '부가세 신고',
    subtitle: '분기 신고 — 매출·매입 요약 후 입력값 안내',
    visibleMonths: [1, 4, 7, 10],
    route: '/filing/vat',
    enabled: false,
  },
  {
    id: 'payroll_statement',
    title: '지급명세서',
    subtitle: '전년도 지급명세 — 해당 시즌에 안내',
    visibleMonths: [2],
    route: '/filing/payroll-statement',
    enabled: false,
  },
  {
    id: 'annual_payroll',
    title: '보수총액 신고',
    subtitle: '4대보험 보수총액 — 해당 시즌에 안내',
    visibleMonths: [3],
    route: '/filing/annual-payroll',
    enabled: false,
  },
];

export function filingsVisibleInMonth(month: number): FilingObligationDef[] {
  return FILING_OBLIGATIONS.filter((item) => {
    if (item.visibleMonths && !item.visibleMonths.includes(month)) {
      return false;
    }
    return true;
  });
}
