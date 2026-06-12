import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  VatStatus,
} from '@prisma/client';
import {
  DEFENSE_ACCOUNT_TITLE,
  DEFENSE_SUB_ACCOUNT_TITLE,
} from '../../chart-of-accounts/chart-of-accounts.types';
import { ClassificationInput, withDisplayLabel } from '../classification.types';
import { suggestVatForProofSource } from '../proof-vat.policy';

/** docs/16 — 미예상 범위밖 최종 방어계정 */
export function matchDefenseFallback(input: ClassificationInput): ReturnType<typeof withDisplayLabel> {
  const vatStatus = suggestVatForProofSource(input.sourceType);
  return withDisplayLabel({
    matchedRuleId: 'RULE_DEFENSE_UNKNOWN_OUT_OF_SCOPE',
    ruleType: ClassificationRuleType.DEFENSE,
    suggestedAccountTitle: DEFENSE_ACCOUNT_TITLE,
    suggestedSubAccountTitle: DEFENSE_SUB_ACCOUNT_TITLE,
    suggestedVatStatus: vatStatus,
    confidence: ClassificationConfidence.LOW,
    requiresReview: false,
    fallbackTier: FallbackTier.UNKNOWN_OUT_OF_SCOPE,
    reviewReason: 'unknown_merchant_after_fallback_chain',
    matchedKeywords: [],
  });
}
