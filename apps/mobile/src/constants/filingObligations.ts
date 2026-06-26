/** docs/02 §5 — 홈 신고 섹션 (시즌·트리거 SSoT) */

export type FilingObligationId =
  | 'withholding'
  | 'vat'
  | 'simple_business_income'
  | 'payroll_statement'
  | 'annual_payroll';

/** calendar_season: visibleMonths = 달력 월(1~12). trigger: API 트리거 시 홈에 합류 */
export type FilingObligationVisibility = 'always' | 'calendar_season' | 'trigger';

export type FilingObligationDef = {
  id: FilingObligationId;
  title: string;
  subtitle: string;
  visibility: FilingObligationVisibility;
  /** calendar_season 전용 — 달력 월(1~12) */
  visibleMonths?: number[];
  route: string;
  enabled: boolean;
};

export const FILING_OBLIGATIONS: FilingObligationDef[] = [
  {
    id: 'withholding',
    title: '원천세 신고',
    subtitle: '급여·원천징수 — 홈택스 입력값 안내',
    visibility: 'always',
    route: '/filing/withholding',
    enabled: true,
  },
  {
    id: 'vat',
    title: '부가세 신고',
    subtitle: '반기 확정·분기 예정 — 홈택스 입력값 안내',
    visibility: 'calendar_season',
    visibleMonths: [1, 4, 7, 10],
    route: '/filing/vat',
    enabled: true,
  },
  {
    id: 'simple_business_income',
    title: '간이지급명세서 (사업소득)',
    subtitle: '지난달 프리랜서·용역 지급 — 홈택스 입력값 안내',
    visibility: 'trigger',
    route: '/filing/simple-business-income',
    enabled: true,
  },
  {
    id: 'payroll_statement',
    title: '지급명세서 (근로)',
    subtitle: '전년도 급여 지급 — 홈택스 입력값 안내',
    visibility: 'calendar_season',
    visibleMonths: [3],
    route: '/filing/payroll-statement',
    enabled: true,
  },
  {
    id: 'annual_payroll',
    title: '보수총액 신고',
    subtitle: '전년도 급여 — 고용·산재 EDI 입력값 안내',
    visibility: 'calendar_season',
    visibleMonths: [3],
    route: '/filing/annual-payroll',
    enabled: true,
  },
];

export function getFilingObligationDef(
  id: FilingObligationId,
): FilingObligationDef | undefined {
  return FILING_OBLIGATIONS.find((item) => item.id === id);
}
