/** docs/02 §5 — 홈 신고 섹션 (시즌·트리거 SSoT) */

/** 홈 「신고」 ⓘ 바텀시트 */
export const FILING_SECTION_FLOW_GUIDE = {
  title: '신고 사용 안내',
  lead: '장부/급여 정리가 끝난 뒤, 여기서 신고값을 확인하고 홈택스에 넣어 제출하세요.',
  steps: [
    {
      label: '① 할 일 마감',
      desc: '이번 달 할 일을 끝까지 처리한 뒤, 홈 하단에서 월 마감을 완료합니다.',
    },
    {
      label: '② 신고값 확인',
      desc: '신고 항목을 눌러 앱이 준비한 입력값/안내를 확인합니다.',
    },
    {
      label: '③ 홈택스 제출',
      desc: '화면 안내에 따라 홈택스에 입력하고 실제로 제출합니다.',
    },
    {
      label: '④ 완료 처리',
      desc: '제출이 끝나면 앱에서 신고 완료를 눌러 마무리합니다.',
    },
  ],
  footnote: '보수총액 신고는 고용/산재 EDI에 입력합니다.',
} as const;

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
