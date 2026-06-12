import type { GreyQuestionType, ReviewAnswerValue } from '@/api/types';

/** 백엔드 enum 표시용 — 세무 판단/매핑은 서버에서 수행 */
export const REVIEW_ANSWER_LABEL: Record<ReviewAnswerValue, string> = {
  OFFICE_SUPPLIES: '소모품 구매',
  OFFICE_EQUIPMENT: '비품(책상·모니터 등)',
  EMPLOYEE_SNACK: '직원 간식/다과',
  CLIENT_GIFT: '거래처 선물',
  EMPLOYEE_MEAL: '직원 식대',
  TEAM_DINNER: '직원 회식',
  CLIENT_MEETING: '거래처 접대',
  LIGHT_COMMERCIAL_VEHICLE: '화물·승합 (경차)',
  GENERAL_PASSENGER_CAR: '승용차',
  PERSONAL_USE: '개인 사용',
  UNKNOWN: '모름',
  PURPOSE_MEAL_SNACK: '식사·간식·커피',
  PURPOSE_AD_MARKETING: '광고·마케팅',
  PURPOSE_TRAVEL_TRANSPORT: '출장·교통(택시·KTX 등)',
  PURPOSE_PARKING_TOLL: '주차·하이패스',
  PURPOSE_OFFICE_SUPPLIES: '사무용품·물품 구매',
  PURPOSE_SERVICE_FEE: '구독·서비스·수수료',
  PURPOSE_RENT_OFFICE: '사무실·임대·공유오피스',
  AR_DIRECT_OPERATING_SALES: '네, 업(직접) 매출이에요',
  AR_OTHER_NON_CLOSING: '아니요, 그 외 매출이에요',
};

/** 백화점 등 — 식사 vs 물품 2지선다 */
export const RETAIL_AMBIGUOUS_MEAL_OR_SUPPLIES_PROMPT_MARK = '식사/음료';

export function getReviewAnswerOptions(question: {
  questionType: GreyQuestionType;
  promptText?: string | null;
}): ReviewAnswerValue[] {
  if (question.questionType === 'RETAIL_AMBIGUOUS') {
    if (
      question.promptText?.includes(RETAIL_AMBIGUOUS_MEAL_OR_SUPPLIES_PROMPT_MARK)
    ) {
      return ANSWERS_BY_QUESTION_TYPE.RETAIL_AMBIGUOUS;
    }
    return ANSWERS_BY_QUESTION_TYPE.INTENT_PURPOSE;
  }
  return ANSWERS_BY_QUESTION_TYPE[question.questionType] ?? [];
}

export const ANSWERS_BY_QUESTION_TYPE: Record<
  GreyQuestionType,
  ReviewAnswerValue[]
> = {
  MARKET_PURCHASE: ['OFFICE_SUPPLIES', 'OFFICE_EQUIPMENT'],
  MEAL_EXPENSE: ['EMPLOYEE_MEAL', 'TEAM_DINNER'],
  RETAIL_AMBIGUOUS: ['EMPLOYEE_MEAL', 'OFFICE_SUPPLIES'],
  VEHICLE_EXPENSE: [
    'LIGHT_COMMERCIAL_VEHICLE',
    'GENERAL_PASSENGER_CAR',
    'PERSONAL_USE',
  ],
  INTENT_PURPOSE: [
    'PURPOSE_MEAL_SNACK',
    'PURPOSE_AD_MARKETING',
    'PURPOSE_TRAVEL_TRANSPORT',
    'PURPOSE_PARKING_TOLL',
    'PURPOSE_OFFICE_SUPPLIES',
    'PURPOSE_SERVICE_FEE',
    'PURPOSE_RENT_OFFICE',
  ],
  AR_SALES_SCOPE: ['AR_DIRECT_OPERATING_SALES', 'AR_OTHER_NON_CLOSING'],
};
