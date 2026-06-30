/** docs/29 — 홈 급여 섹션 SSoT */

/** 홈 「급여」 ⓘ 바텀시트 */
export const PAYROLL_SECTION_FLOW_GUIDE = {
  title: '급여 사용 안내',
  lead: '평소 급여 기초를 관리하고, 신고가 끝난 달의 급여대장을 확인하는 곳입니다. 장부/신고와 역할이 다릅니다.',
  steps: [
    {
      label: '① 기초자료/4대보험',
      desc: '직원, 기본급, 4대보험 가입 등을 등록합니다. 매달 여기서 급여를 입력하는 화면이 아닙니다.',
    },
    {
      label: '② 원천세 신고',
      desc: '위 신고 섹션에서 원천세를 확인하고 발행합니다. 급여대장은 신고 완료 시 확정됩니다.',
    },
    {
      label: '③ 발행된 급여대장',
      desc: '신고 완료(FILED)한 달의 급여 기록을 조회합니다.',
    },
    {
      label: '④ 프리랜서/용역 지급',
      desc: '프리랜서/용역 지급이 있으면 등록합니다. 간이지급명세서 신고에 사용됩니다.',
    },
  ],
  footnote:
    '보험만 달라지는 달은 원천세 「변동 있어요」로 기초자료 화면에서 조정할 수 있습니다.',
} as const;

export const PAYROLL_SECTION_COPY = {
  title: '급여',
  setupRowTitle: '기초자료/4대보험',
  issuedRowTitle: '발행된 급여대장',
  freelancerRowTitle: '지급명세서 (프리랜서/용역)',
  freelancerRowEmpty: '이번 달 프리랜서/용역 지급이 있으면 등록',
} as const;
