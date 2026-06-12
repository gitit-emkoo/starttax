import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  GreyQuestionType,
  VatStatus,
} from '@prisma/client';
import {
  ClassificationInput,
  ClassificationRuleResult,
  withDisplayLabel,
} from '../classification.types';
import { compactIncludes } from '../merchant/merchant-normalizer';
import { NormalizedMerchant } from '../merchant/merchant-normalizer.types';
import {
  isOverCafeThreshold,
  isOverMartThreshold,
  isOverMealThreshold,
} from './amount-threshold.policy';
import { isLateNight } from './time-pattern.policy';

const DELIVERY_KEYWORDS = [
  '배달의민족',
  '배민',
  '쿠팡이츠',
  '요기요',
  '배달',
  'BAEMIN',
  'YOGIYO',
];

const CAFE_KEYWORDS = ['스타벅스', 'STARBUCKS', '카페', '커피', 'COFFEE', '이디야', 'EDIYA'];

const MEAL_KEYWORDS = [
  '식당',
  '음식',
  '맛집',
  '돈까스',
  '레스토랑',
  '한식',
  '중식',
  '일식',
  '분식',
];

const CONVENIENCE_KEYWORDS = [
  'GS25',
  'CU',
  '씨유',
  '이마트24',
  'EMART24',
  '세븐일레븐',
  '7ELEVEN',
  '편의점',
];

const MART_KEYWORDS = [
  '하이마트',
  'HIMART',
  '마트',
  'MART',
  '이마트',
  'EMART',
  '홈플러스',
  'HOMEPLUS',
  '코스트코',
  'COSTCO',
  '다이소',
  'DAISO',
  '쿠팡',
  'COUPANG',
];

const ENTERTAINMENT_HINTS = ['접대', '거래처', '선물', '경조', '와인', '주류'];

function baseMeal(
  ruleId: string,
  sub: string,
  tier: FallbackTier,
  keywords: string[],
): ClassificationRuleResult {
  return withDisplayLabel({
    matchedRuleId: ruleId,
    ruleType: ClassificationRuleType.FALLBACK,
    suggestedAccountTitle: '복리후생비',
    suggestedSubAccountTitle: sub,
    suggestedVatStatus: VatStatus.DEDUCTIBLE,
    confidence:
      tier === FallbackTier.TIME_INFERRED
        ? ClassificationConfidence.HIGH
        : ClassificationConfidence.MEDIUM,
    requiresReview: false,
    fallbackTier: tier,
    matchedKeywords: keywords,
  });
}

const MEAL_HIGH_AMOUNT_PROMPT = '직원 식대인가요, 회식인가요?';

function highAmountQuestion(
  ruleId: string,
  questionType: GreyQuestionType,
  promptText: string,
  reviewReason: string,
  keywords: string[],
): ClassificationRuleResult {
  return withDisplayLabel({
    matchedRuleId: ruleId,
    ruleType: ClassificationRuleType.GREYLIST,
    suggestedAccountTitle: '복리후생비',
    suggestedSubAccountTitle: '식대',
    suggestedVatStatus: VatStatus.DEDUCTIBLE,
    confidence: ClassificationConfidence.MEDIUM,
    requiresReview: true,
    fallbackTier: FallbackTier.AMOUNT_INFERRED,
    matchedKeywords: keywords,
    reviewReason,
    greyQuestionType: questionType,
    promptText,
  });
}

function detectCategory(merchant: NormalizedMerchant): {
  kind: 'delivery' | 'cafe' | 'meal' | 'convenience' | 'mart' | null;
  keywords: string[];
} {
  const hay = merchant.compact;
  if (merchant.canonical === 'COUPANG_BIZ') return { kind: null, keywords: [] };
  if (merchant.canonical === 'GS25' || merchant.canonical === 'CU') {
    return { kind: 'convenience', keywords: ['GS25/CU'] };
  }
  if (compactIncludes(merchant, DELIVERY_KEYWORDS)) {
    return { kind: 'delivery', keywords: ['delivery'] };
  }
  if (merchant.canonical === 'STARBUCKS' || compactIncludes(merchant, CAFE_KEYWORDS)) {
    return { kind: 'cafe', keywords: ['cafe'] };
  }
  if (compactIncludes(merchant, CONVENIENCE_KEYWORDS)) {
    return { kind: 'convenience', keywords: ['convenience'] };
  }
  if (merchant.canonical === 'COUPANG' || compactIncludes(merchant, MART_KEYWORDS)) {
    return { kind: 'mart', keywords: ['mart'] };
  }
  if (compactIncludes(merchant, MEAL_KEYWORDS)) {
    return { kind: 'meal', keywords: ['meal'] };
  }
  return { kind: null, keywords: [] };
}

export function inferCategoryRule(
  input: ClassificationInput,
  merchant: NormalizedMerchant,
): ClassificationRuleResult | null {
  const { kind, keywords } = detectCategory(merchant);
  if (!kind) return null;

  const entertainment = compactIncludes(merchant, ENTERTAINMENT_HINTS);

  if (kind === 'delivery') {
    if (isLateNight(input.transactionHour)) {
      return baseMeal('RULE_DELIVERY_LATE_NIGHT', '야근식대', FallbackTier.TIME_INFERRED, [
        'late_delivery',
      ]);
    }
    if (isOverMealThreshold(input.amount) || entertainment) {
      return highAmountQuestion(
        'RULE_MEAL_HIGH_AMOUNT_QUESTION',
        GreyQuestionType.MEAL_EXPENSE,
        MEAL_HIGH_AMOUNT_PROMPT,
        entertainment ? 'entertainment_hint' : 'meal_over_threshold',
        keywords,
      );
    }
    return baseMeal('RULE_DELIVERY_DEFAULT', '식대', FallbackTier.CATEGORY_INFERRED, keywords);
  }

  if (kind === 'cafe') {
    if (isOverCafeThreshold(input.amount) || entertainment) {
      return highAmountQuestion(
        'RULE_CAFE_HIGH_AMOUNT_QUESTION',
        GreyQuestionType.MEAL_EXPENSE,
        '이 음료/커피 비용은 어떤 용도인가요?',
        entertainment ? 'entertainment_hint' : 'cafe_over_threshold',
        keywords,
      );
    }
    return baseMeal('RULE_CAFE_SMALL_DEFAULT', '간식대', FallbackTier.CATEGORY_INFERRED, keywords);
  }

  if (kind === 'meal') {
    if (isOverMealThreshold(input.amount) || entertainment) {
      return highAmountQuestion(
        'RULE_MEAL_HIGH_AMOUNT_QUESTION',
        GreyQuestionType.MEAL_EXPENSE,
        MEAL_HIGH_AMOUNT_PROMPT,
        entertainment ? 'entertainment_hint' : 'meal_over_threshold',
        keywords,
      );
    }
    return baseMeal('RULE_MEAL_SMALL_DEFAULT', '식대', FallbackTier.CATEGORY_INFERRED, keywords);
  }

  if (kind === 'convenience') {
    if (isOverMartThreshold(input.amount) || entertainment) {
      return highAmountQuestion(
        'RULE_MART_HIGH_AMOUNT_QUESTION',
        GreyQuestionType.MARKET_PURCHASE,
        '소모품 구매인가요, 비품(책상·모니터 등) 구매인가요?',
        entertainment ? 'entertainment_hint' : 'mart_over_threshold',
        keywords,
      );
    }
    return baseMeal(
      'RULE_CONVENIENCE_SMALL_DEFAULT',
      '기타복리후생',
      FallbackTier.CATEGORY_INFERRED,
      keywords,
    );
  }

  if (kind === 'mart') {
    if (isOverMartThreshold(input.amount) || entertainment) {
      return highAmountQuestion(
        'RULE_MART_HIGH_AMOUNT_QUESTION',
        GreyQuestionType.MARKET_PURCHASE,
        '소모품 구매인가요, 비품(책상·모니터 등) 구매인가요?',
        entertainment ? 'entertainment_hint' : 'mart_over_threshold',
        keywords,
      );
    }
    return baseMeal(
      'RULE_MART_SMALL_DEFAULT',
      '기타복리후생',
      FallbackTier.CATEGORY_INFERRED,
      keywords,
    );
  }

  return null;
}
