import type {
  PaymentStatementFiling,
  PaymentStatementHometaxPayload,
} from '@/api/endpoints/payment-statement';
import { calcBusinessIncomeWithholdingParts } from '@/lib/business-income-withholding';
import { formatAmount } from '@/lib/format';

const DEFAULT_NAV_PATH =
  '홈택스 › 신청/제출 › (일용·간이·용역) 소득자료 제출 › (일용·간이·용역) 직접작성 제출';

const DEFAULT_FORM_SELECTION = '간이지급명세서(거주자의 사업소득)';

function buildLegacyPayeeFields(
  line: PaymentStatementFiling['lines'][number],
  paymentYear: number,
  paymentMonth: number,
) {
  const gross = Number(line.grossAmount);
  const parts = calcBusinessIncomeWithholdingParts(gross);

  return [
    { code: '·', label: '내/외국인', value: '내국인' },
    ...(line.businessRegistrationNumber
      ? [
          {
            code: '·',
            label: '주민(사업자)등록번호',
            value: line.businessRegistrationNumber,
            hint: '「확인」 버튼으로 조회',
          },
        ]
      : [
          {
            code: '·',
            label: '주민(사업자)등록번호',
            value: '앱에 없음 — 홈택스에서 직접 입력',
            hint: '「확인」 버튼으로 조회',
          },
        ]),
    { code: '·', label: '성명(상호)', value: line.payeeName },
    {
      code: '·',
      label: '업종구분',
      value: '홈택스 「검색」에서 소득자 업종 선택',
      hint: '선택 후 세율 3%·세액 자동 계산',
    },
    { code: '·', label: '귀속연도', value: `${paymentYear}년` },
    { code: '·', label: '귀속월', value: `${paymentMonth}월` },
    { code: '·', label: '지급액', value: `${formatAmount(gross)}원` },
    { code: '·', label: '세율', value: '3 %' },
    {
      code: '·',
      label: '소득세',
      value: `${formatAmount(parts.incomeTax)}원`,
    },
    {
      code: '·',
      label: '지방소득세',
      value: `${formatAmount(parts.localTax)}원`,
    },
    {
      code: '·',
      label: '계',
      value: `${formatAmount(parts.total)}원`,
      hint: '소득세+지방소득세',
    },
  ];
}

/** DB에 저장된 구형 payload(footnote·구 칸번호 형식) 호환 */
export function normalizePaymentStatementHometaxPayload(
  filing: PaymentStatementFiling,
  payload: PaymentStatementHometaxPayload | Record<string, unknown>,
): PaymentStatementHometaxPayload {
  const raw = payload as Partial<PaymentStatementHometaxPayload> & {
    footnote?: string;
  };

  const hasNewShape =
    Array.isArray(raw.payeeBlocks) &&
    Array.isArray(raw.summaryLines) &&
    Array.isArray(raw.setupLines);

  if (hasNewShape) {
    return {
      form: 'SIMPLE_BUSINESS_INCOME',
      paymentYear: raw.paymentYear ?? filing.paymentYear,
      paymentMonth: raw.paymentMonth ?? filing.paymentMonth,
      filingYear: raw.filingYear ?? filing.filingYear,
      filingMonth: raw.filingMonth ?? filing.filingMonth,
      navPath: raw.navPath ?? DEFAULT_NAV_PATH,
      formSelection: raw.formSelection ?? DEFAULT_FORM_SELECTION,
      totalPayment: raw.totalPayment ?? filing.totalPayment,
      withholdingTax: raw.withholdingTax ?? filing.withholdingTax,
      totalIncomeTax: raw.totalIncomeTax ?? '0',
      totalLocalTax: raw.totalLocalTax ?? '0',
      payeeCount: raw.payeeCount ?? filing.payeeCount,
      setupLines: raw.setupLines ?? [],
      summaryLines: raw.summaryLines ?? [],
      payeeBlocks: raw.payeeBlocks ?? [],
      footnotes: raw.footnotes ?? (raw.footnote ? [raw.footnote] : []),
      guideMessage:
        raw.guideMessage ??
        '사업자 기본사항에서 명세서·지급연월을 맞춘 뒤, 수취인별 상세내역을 입력하세요.',
    };
  }

  const totalPayment = raw.totalPayment ?? filing.totalPayment;
  const withholdingTax = raw.withholdingTax ?? filing.withholdingTax;
  const payeeCount = raw.payeeCount ?? filing.payeeCount;
  const paymentYear = raw.paymentYear ?? filing.paymentYear;
  const paymentMonth = raw.paymentMonth ?? filing.paymentMonth;

  let totalIncomeTax = 0;
  let totalLocalTax = 0;

  const payeeBlocks = filing.lines.map((line) => {
    const gross = Number(line.grossAmount);
    const parts = calcBusinessIncomeWithholdingParts(gross);
    totalIncomeTax += parts.incomeTax;
    totalLocalTax += parts.localTax;

    return {
      payeeName: line.payeeName,
      businessRegistrationNumber: line.businessRegistrationNumber,
      paymentDate: line.paymentDate.slice(0, 10),
      grossAmount: line.grossAmount,
      incomeTax: String(parts.incomeTax),
      localTax: String(parts.localTax),
      withholdingTax: line.withholdingTax,
      fields: buildLegacyPayeeFields(line, paymentYear, paymentMonth),
    };
  });

  return {
    form: 'SIMPLE_BUSINESS_INCOME',
    paymentYear,
    paymentMonth,
    filingYear: raw.filingYear ?? filing.filingYear,
    filingMonth: raw.filingMonth ?? filing.filingMonth,
    navPath: DEFAULT_NAV_PATH,
    formSelection: DEFAULT_FORM_SELECTION,
    totalPayment,
    withholdingTax,
    totalIncomeTax: String(totalIncomeTax),
    totalLocalTax: String(totalLocalTax),
    payeeCount,
    setupLines: [
      {
        code: '·',
        label: '(지급)명세서 선택',
        value: DEFAULT_FORM_SELECTION,
      },
      { code: '·', label: '제출구분', value: '정기신고' },
      {
        code: '·',
        label: '지급연도-지급월',
        value: `${paymentYear}년 ${String(paymentMonth).padStart(2, '0')}월`,
      },
    ],
    summaryLines: [
      { code: '·', label: '총 인원', value: `${payeeCount}명` },
      {
        code: '·',
        label: '총 지급액',
        value: `${formatAmount(Number(totalPayment))}원`,
      },
      {
        code: '·',
        label: '원천징수 합계(계)',
        value: `${formatAmount(Number(withholdingTax))}원`,
      },
    ],
    payeeBlocks,
    footnotes: raw.footnote
      ? [raw.footnote]
      : [
          '저장된 신고값 형식이 이전 버전입니다. 「신고값 다시 계산」을 누르면 최신 홈택스 칸 안내로 갱신됩니다.',
        ],
    guideMessage:
      '사업자 기본사항에서 명세서·지급연월을 맞춘 뒤, 수취인별 상세내역을 입력하세요.',
  };
}
