import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  VatStatus,
} from '@prisma/client';
import { getDisplayLabel } from '../../chart-of-accounts/chart-of-accounts.registry';
import { ClassificationInput, ClassificationRuleResult } from '../classification.types';
import { compactIncludes } from '../merchant/merchant-normalizer';
import { NormalizedMerchant } from '../merchant/merchant-normalizer.types';

export function buildRuleResult(params: {
  ruleId: string;
  ruleType: ClassificationRuleType;
  accountTitle: string;
  subAccountTitle: string;
  vatStatus: VatStatus;
  confidence: ClassificationConfidence;
  requiresReview: boolean;
  fallbackTier: FallbackTier;
  greyQuestionType?: ClassificationRuleResult['greyQuestionType'];
  promptText?: string;
  matchedKeywords?: string[];
  reviewReason?: string;
}): ClassificationRuleResult {
  return {
    matchedRuleId: params.ruleId,
    ruleType: params.ruleType,
    suggestedAccountTitle: params.accountTitle,
    suggestedSubAccountTitle: params.subAccountTitle,
    suggestedVatStatus: params.vatStatus,
    suggestedAccountDisplayLabel: getDisplayLabel(params.accountTitle, params.subAccountTitle),
    confidence: params.confidence,
    requiresReview: params.requiresReview,
    fallbackTier: params.fallbackTier,
    greyQuestionType: params.greyQuestionType,
    promptText: params.promptText,
    matchedKeywords: params.matchedKeywords,
    reviewReason: params.reviewReason,
  };
}

export function matchByKeywords(
  merchant: NormalizedMerchant,
  ruleId: string,
  ruleType: ClassificationRuleType,
  keywords: string[],
  accountTitle: string,
  subAccountTitle: string,
  vatStatus: VatStatus,
  confidence: ClassificationConfidence,
  requiresReview: boolean,
  fallbackTier: FallbackTier,
  options?: {
    canonical?: string;
    greyQuestionType?: ClassificationRuleResult['greyQuestionType'];
    promptText?: string;
    matchedKeywords?: string[];
    reviewReason?: string;
  },
): ClassificationRuleResult | null {
  if (options?.canonical && merchant.canonical === options.canonical) {
    return buildRuleResult({
      ruleId,
      ruleType,
      accountTitle,
      subAccountTitle,
      vatStatus,
      confidence,
      requiresReview,
      fallbackTier,
      greyQuestionType: options.greyQuestionType,
      promptText: options.promptText,
      matchedKeywords: options.matchedKeywords ?? keywords,
      reviewReason: options.reviewReason,
    });
  }
  if (compactIncludes(merchant, keywords)) {
    return buildRuleResult({
      ruleId,
      ruleType,
      accountTitle,
      subAccountTitle,
      vatStatus,
      confidence,
      requiresReview,
      fallbackTier,
      greyQuestionType: options?.greyQuestionType,
      promptText: options?.promptText,
      matchedKeywords: options?.matchedKeywords ?? keywords,
      reviewReason: options?.reviewReason,
    });
  }
  return null;
}

/** AWS USD 등 — 외화 키워드만으로 whitelist 차단하지 않음 */
export function shouldSkipForeignKeywordBlock(
  merchant: NormalizedMerchant,
  input: ClassificationInput,
): boolean {
  const foreignHints = ['USD', 'EUR', '외화', '환전'];
  return compactIncludes(merchant, foreignHints);
}
