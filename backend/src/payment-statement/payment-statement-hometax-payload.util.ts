import { PaymentStatementKind } from '@prisma/client';
import { calcBusinessIncomeWithholdingParts } from './business-income-withholding.util';

export type PaymentStatementHometaxFieldLine = {
  code: string;
  label: string;
  value: string;
  hint?: string;
};

export type PaymentStatementHometaxPayeeBlock = {
  payeeName: string;
  businessRegistrationNumber: string | null;
  paymentDate: string;
  grossAmount: string;
  incomeTax: string;
  localTax: string;
  withholdingTax: string;
  fields: PaymentStatementHometaxFieldLine[];
};

export type PaymentStatementHometaxPayload = {
  form: 'SIMPLE_BUSINESS_INCOME';
  paymentYear: number;
  paymentMonth: number;
  filingYear: number;
  filingMonth: number;
  navPath: string;
  formSelection: string;
  totalPayment: string;
  withholdingTax: string;
  totalIncomeTax: string;
  totalLocalTax: string;
  payeeCount: number;
  setupLines: PaymentStatementHometaxFieldLine[];
  summaryLines: PaymentStatementHometaxFieldLine[];
  payeeBlocks: PaymentStatementHometaxPayeeBlock[];
  footnotes: string[];
  guideMessage: string;
};

type LineInput = {
  payeeName: string;
  businessRegistrationNumber: string | null;
  paymentDate: Date;
  grossAmount: bigint;
  withholdingTax: bigint;
};

function money(value: bigint | number): string {
  return typeof value === 'bigint' ? value.toString() : String(Math.round(value));
}

function formatWon(value: bigint | number): string {
  return `${money(value)}원`;
}

function buildPayeeBlock(
  line: LineInput,
  paymentYear: number,
  paymentMonth: number,
): PaymentStatementHometaxPayeeBlock {
  const gross = Number(line.grossAmount);
  const parts = calcBusinessIncomeWithholdingParts(gross);

  return {
    payeeName: line.payeeName,
    businessRegistrationNumber: line.businessRegistrationNumber,
    paymentDate: line.paymentDate.toISOString().slice(0, 10),
    grossAmount: money(line.grossAmount),
    incomeTax: money(parts.incomeTax),
    localTax: money(parts.localTax),
    withholdingTax: money(line.withholdingTax),
    fields: [
      {
        code: '·',
        label: '내/외국인',
        value: '내국인',
      },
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
      {
        code: '·',
        label: '성명(상호)',
        value: line.payeeName,
      },
      {
        code: '·',
        label: '업종구분',
        value: '홈택스 「검색」에서 소득자 업종 선택',
        hint: '선택 후 세율 3%·세액 자동 계산',
      },
      {
        code: '·',
        label: '귀속연도',
        value: `${paymentYear}년`,
      },
      {
        code: '·',
        label: '귀속월',
        value: `${paymentMonth}월`,
      },
      {
        code: '·',
        label: '지급액',
        value: formatWon(line.grossAmount),
      },
      {
        code: '·',
        label: '세율',
        value: '3 %',
      },
      {
        code: '·',
        label: '소득세',
        value: formatWon(parts.incomeTax),
        hint: '지급액×3% (원 미만 절사)',
      },
      {
        code: '·',
        label: '지방소득세',
        value: formatWon(parts.localTax),
        hint: '소득세×10% (원 미만 절사)',
      },
      {
        code: '·',
        label: '계',
        value: formatWon(parts.total),
        hint: '소득세+지방소득세 (= 앱 원천 3.3%)',
      },
    ],
  };
}

export function buildSimpleBusinessHometaxPayload(input: {
  paymentYear: number;
  paymentMonth: number;
  filingYear: number;
  filingMonth: number;
  totalPayment: bigint;
  withholdingTax: bigint;
  payeeCount: number;
  lines: LineInput[];
}): PaymentStatementHometaxPayload {
  const payeeBlocks = input.lines.map((line) =>
    buildPayeeBlock(line, input.paymentYear, input.paymentMonth),
  );
  const totalIncomeTax = payeeBlocks.reduce(
    (sum, block) => sum + Number(block.incomeTax),
    0,
  );
  const totalLocalTax = payeeBlocks.reduce(
    (sum, block) => sum + Number(block.localTax),
    0,
  );

  const setupLines: PaymentStatementHometaxFieldLine[] = [
    {
      code: '·',
      label: '(지급)명세서 선택',
      value: '간이지급명세서(거주자의 사업소득)',
    },
    {
      code: '·',
      label: '제출구분',
      value: '정기신고',
    },
    {
      code: '·',
      label: '지급연도-지급월',
      value: `${input.paymentYear}년 ${String(input.paymentMonth).padStart(2, '0')}월`,
      hint: '지급한 달(귀속월)과 동일하게 맞춤',
    },
  ];

  const summaryLines: PaymentStatementHometaxFieldLine[] = [
    {
      code: '·',
      label: '총 인원',
      value: `${input.payeeCount}명`,
      hint: '상세내역 목록 하단',
    },
    {
      code: '·',
      label: '총 지급액',
      value: formatWon(input.totalPayment),
    },
    {
      code: '·',
      label: '소득세 합계',
      value: formatWon(totalIncomeTax),
    },
    {
      code: '·',
      label: '지방소득세 합계',
      value: formatWon(totalLocalTax),
    },
    {
      code: '·',
      label: '원천징수 합계(계)',
      value: formatWon(input.withholdingTax),
    },
  ];

  const footnotes = [
    '「상세내역 작성하기」 아래 「소득자 인적사항 및 소득 내역」 폼에 수취인별로 입력한 뒤 등록하세요.',
    '업종구분은 홈택스 「검색」으로 선택합니다. 선택 후 세율 3%·소득세·지방소득세가 자동 계산되면 앱 값과 맞는지 확인하세요.',
    '건수가 많으면 엑셀 서식 업로드도 가능합니다.',
  ];

  if (input.payeeCount === 1) {
    footnotes.unshift('수취인 1명이면 아래 「수취인별 입력」을 폼에 그대로 넣으면 됩니다.');
  }

  return {
    form: 'SIMPLE_BUSINESS_INCOME',
    paymentYear: input.paymentYear,
    paymentMonth: input.paymentMonth,
    filingYear: input.filingYear,
    filingMonth: input.filingMonth,
    navPath:
      '홈택스 › 신청/제출 › (일용·간이·용역) 소득자료 제출 › (일용·간이·용역) 직접작성 제출',
    formSelection: '간이지급명세서(거주자의 사업소득)',
    totalPayment: money(input.totalPayment),
    withholdingTax: money(input.withholdingTax),
    totalIncomeTax: money(totalIncomeTax),
    totalLocalTax: money(totalLocalTax),
    payeeCount: input.payeeCount,
    setupLines,
    summaryLines,
    payeeBlocks,
    footnotes,
    guideMessage:
      '사업자 기본사항에서 명세서·지급연월을 맞춘 뒤, 수취인별 상세내역을 입력하세요.',
  };
}

export const SIMPLE_BUSINESS_INCOME_KIND = PaymentStatementKind.SIMPLE_BUSINESS_INCOME;
