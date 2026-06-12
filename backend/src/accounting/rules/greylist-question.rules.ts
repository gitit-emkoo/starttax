import { GreyQuestionType, ReviewAnswerValue, VatStatus } from '@prisma/client';
import { AnswerMappingResult } from './classification.types';

const ANSWER_MAPPINGS: Record<
  GreyQuestionType,
  Partial<Record<ReviewAnswerValue, AnswerMappingResult>>
> = {
  MARKET_PURCHASE: {
    [ReviewAnswerValue.OFFICE_SUPPLIES]: {
      accountTitle: '소모품비',
      subAccountTitle: '사무소모품',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.OFFICE_EQUIPMENT]: {
      accountTitle: '비품',
      subAccountTitle: '기타비품',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.EMPLOYEE_SNACK]: {
      accountTitle: '복리후생비',
      subAccountTitle: '간식대',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.CLIENT_GIFT]: {
      accountTitle: '접대비',
      subAccountTitle: '선물',
      vatStatus: VatStatus.NON_DEDUCTIBLE,
      entertainmentViolation: true,
      requiresReceipt: true,
    },
    [ReviewAnswerValue.PERSONAL_USE]: {
      accountTitle: '복리후생비',
      subAccountTitle: '식대',
      vatStatus: VatStatus.NON_DEDUCTIBLE,
    },
  },
  MEAL_EXPENSE: {
    [ReviewAnswerValue.EMPLOYEE_MEAL]: {
      accountTitle: '복리후생비',
      subAccountTitle: '식대',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.TEAM_DINNER]: {
      accountTitle: '복리후생비',
      subAccountTitle: '회식대',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.CLIENT_MEETING]: {
      accountTitle: '접대비',
      subAccountTitle: '식사접대',
      vatStatus: VatStatus.NON_DEDUCTIBLE,
      entertainmentViolation: true,
      requiresReceipt: true,
    },
    [ReviewAnswerValue.PERSONAL_USE]: {
      accountTitle: '복리후생비',
      subAccountTitle: '식대',
      vatStatus: VatStatus.NON_DEDUCTIBLE,
    },
  },
  VEHICLE_EXPENSE: {
    [ReviewAnswerValue.LIGHT_COMMERCIAL_VEHICLE]: {
      accountTitle: '차량유지비',
      subAccountTitle: '주유비',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.GENERAL_PASSENGER_CAR]: {
      accountTitle: '차량유지비',
      subAccountTitle: '주유비',
      vatStatus: VatStatus.NON_DEDUCTIBLE,
    },
    [ReviewAnswerValue.PERSONAL_USE]: {
      accountTitle: '복리후생비',
      subAccountTitle: '식대',
      vatStatus: VatStatus.NON_DEDUCTIBLE,
    },
  },
  RETAIL_AMBIGUOUS: {
    [ReviewAnswerValue.EMPLOYEE_MEAL]: {
      accountTitle: '복리후생비',
      subAccountTitle: '식대',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.OFFICE_SUPPLIES]: {
      accountTitle: '소모품비',
      subAccountTitle: '사무소모품',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
  },
  INTENT_PURPOSE: {
    [ReviewAnswerValue.PURPOSE_MEAL_SNACK]: {
      accountTitle: '복리후생비',
      subAccountTitle: '식대',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.PURPOSE_AD_MARKETING]: {
      accountTitle: '광고선전비',
      subAccountTitle: 'SNS광고',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.PURPOSE_TRAVEL_TRANSPORT]: {
      accountTitle: '여비교통비',
      subAccountTitle: '출장교통',
      vatStatus: VatStatus.NON_DEDUCTIBLE,
    },
    [ReviewAnswerValue.PURPOSE_PARKING_TOLL]: {
      accountTitle: '여비교통비',
      subAccountTitle: '주차비',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.PURPOSE_OFFICE_SUPPLIES]: {
      accountTitle: '소모품비',
      subAccountTitle: '사무소모품',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.PURPOSE_SERVICE_FEE]: {
      accountTitle: '지급수수료',
      subAccountTitle: 'SaaS',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
    [ReviewAnswerValue.PURPOSE_RENT_OFFICE]: {
      accountTitle: '지급임차료',
      subAccountTitle: '공유오피스',
      vatStatus: VatStatus.DEDUCTIBLE,
    },
  },
  AR_SALES_SCOPE: {},
};

export function mapAnswerToAccountVat(
  questionType: GreyQuestionType,
  answerValue: ReviewAnswerValue,
): AnswerMappingResult | null {
  return ANSWER_MAPPINGS[questionType]?.[answerValue] ?? null;
}

const PURPOSE_ANSWER_PREFIX = 'PURPOSE_';

/** DB questionType과 UI 선택지 불일치 시(legacy RETAIL + intent 답) 매핑 */
export function resolveReviewAnswerMapping(
  questionType: GreyQuestionType,
  answerValue: ReviewAnswerValue,
): AnswerMappingResult | null {
  const direct = mapAnswerToAccountVat(questionType, answerValue);
  if (direct) {
    return direct;
  }
  if (answerValue.startsWith(PURPOSE_ANSWER_PREFIX)) {
    return mapAnswerToAccountVat(
      GreyQuestionType.INTENT_PURPOSE,
      answerValue,
    );
  }
  return null;
}

export function greyQuestionTypeFromRuleId(ruleId: string): GreyQuestionType | null {
  if (ruleId.includes('UNKNOWN_MERCHANT')) {
    return GreyQuestionType.INTENT_PURPOSE;
  }
  if (ruleId.includes('RETAIL')) {
    return GreyQuestionType.RETAIL_AMBIGUOUS;
  }
  if (ruleId.includes('MEAL') || ruleId.includes('CAFE')) {
    return GreyQuestionType.MEAL_EXPENSE;
  }
  if (ruleId.includes('MART') || ruleId.includes('MARKET')) {
    return GreyQuestionType.MARKET_PURCHASE;
  }
  if (ruleId.includes('VEHICLE')) {
    return GreyQuestionType.VEHICLE_EXPENSE;
  }
  return null;
}
