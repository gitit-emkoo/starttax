import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  GreyQuestionType,
  VatStatus,
} from '@prisma/client';
import { ClassificationRuleResult, withDisplayLabel } from '../classification.types';
import { compactIncludes } from '../merchant/merchant-normalizer';
import { NormalizedMerchant } from '../merchant/merchant-normalizer.types';

export const RETAIL_AMBIGUOUS_PROMPT = '식사/음료인가요, 물품 구매인가요?';
export const UNKNOWN_MERCHANT_PROMPT =
  '이 사용은 어떤 비용에 가까운가요?';

const RETAIL_AMBIGUOUS_KEYWORDS = [
  '아울렛',
  'OUTLET',
  '백화점',
  'DEPARTMENT',
  '현대백화점',
  '롯데백화점',
  '신세계',
  '갤러리아',
  '스타필드',
  '타임스퀘어',
  'IFC',
];

function retailAmbiguousQuestion(
  ruleId: string,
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
    confidence: ClassificationConfidence.LOW,
    requiresReview: true,
    fallbackTier: FallbackTier.CATEGORY_INFERRED,
    matchedKeywords: keywords,
    reviewReason,
    greyQuestionType: GreyQuestionType.RETAIL_AMBIGUOUS,
    promptText,
  });
}

export function inferRetailAmbiguousRule(
  merchant: NormalizedMerchant,
): ClassificationRuleResult | null {
  if (!compactIncludes(merchant, RETAIL_AMBIGUOUS_KEYWORDS)) {
    return null;
  }
  return retailAmbiguousQuestion(
    'RULE_RETAIL_AMBIGUOUS',
    RETAIL_AMBIGUOUS_PROMPT,
    'ambiguous_retail_merchant',
    ['retail_ambiguous'],
  );
}

function unknownIntentPurposeQuestion(
  ruleId: string,
  reviewReason: string,
): ClassificationRuleResult {
  return withDisplayLabel({
    matchedRuleId: ruleId,
    ruleType: ClassificationRuleType.GREYLIST,
    suggestedAccountTitle: '',
    suggestedSubAccountTitle: '',
    suggestedVatStatus: VatStatus.DEDUCTIBLE,
    confidence: ClassificationConfidence.LOW,
    requiresReview: true,
    fallbackTier: FallbackTier.CATEGORY_INFERRED,
    matchedKeywords: ['unknown'],
    reviewReason,
    greyQuestionType: GreyQuestionType.INTENT_PURPOSE,
    promptText: UNKNOWN_MERCHANT_PROMPT,
  });
}

/** fallback chain 최종 — 미매칭도 확인 질문 (무질문 defense 금지) */
export function matchUnknownMerchantQuestion(
  _merchant: NormalizedMerchant,
): ClassificationRuleResult {
  return unknownIntentPurposeQuestion(
    'RULE_UNKNOWN_MERCHANT_QUESTION',
    'unknown_merchant_after_fallback_chain',
  );
}
