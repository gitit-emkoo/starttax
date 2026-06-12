import { GreyQuestionType, ReviewAnswerValue, VatStatus } from '@prisma/client';

export const AR_SALES_SCOPE_PROMPT =
  '이 세금계산서는 업(직접) 매출에 해당하나요?';

export const AR_OTHER_CLOSING_NOTICE =
  '회계처리는 반영되지만, 이번 달 결산(셀프결산) 범위에는 포함되지 않습니다.';

export type ArSalesAnswerMapping = {
  accountTitle: string;
  subAccountTitle: string;
  vatStatus: VatStatus;
  closingEligible: boolean;
};

const AR_SALES_MAPPINGS: Partial<
  Record<ReviewAnswerValue, ArSalesAnswerMapping>
> = {
  [ReviewAnswerValue.AR_DIRECT_OPERATING_SALES]: {
    accountTitle: '서비스매출',
    subAccountTitle: '플랫폼매출',
    vatStatus: VatStatus.DEDUCTIBLE,
    closingEligible: true,
  },
  [ReviewAnswerValue.AR_OTHER_NON_CLOSING]: {
    accountTitle: '기타매출',
    subAccountTitle: '결산범위외',
    vatStatus: VatStatus.DEDUCTIBLE,
    closingEligible: false,
  },
};

export function resolveArSalesReviewAnswer(
  questionType: GreyQuestionType,
  answerValue: ReviewAnswerValue,
): ArSalesAnswerMapping | null {
  if (questionType !== GreyQuestionType.AR_SALES_SCOPE) {
    return null;
  }
  return AR_SALES_MAPPINGS[answerValue] ?? null;
}
