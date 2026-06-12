import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  VatStatus,
} from '@prisma/client';
import {
  MISC_EXPENSE_ACCOUNT_TITLE,
  MISC_EXPENSE_SUB_ACCOUNT_TITLE,
} from '../../chart-of-accounts/chart-of-accounts.types';
import { withDisplayLabel } from '../classification.types';
import { compactIncludes } from '../merchant/merchant-normalizer';
import { NormalizedMerchant } from '../merchant/merchant-normalizer.types';
import { suggestVatForProofSource } from '../proof-vat.policy';
import { ClassificationInput } from '../classification.types';

const MISC_KEYWORDS = ['종량제봉투', '봉투', '잡화', '생활잡화'];

/** 범위 안 명시적 소액 잡비만 — 미매칭 fallback 아님 */
export function matchExplicitMiscExpense(
  input: ClassificationInput,
  merchant: NormalizedMerchant,
): ReturnType<typeof withDisplayLabel> | null {
  if (!compactIncludes(merchant, MISC_KEYWORDS)) {
    return null;
  }
  return withDisplayLabel({
    matchedRuleId: 'RULE_MISC_EXPENSE_EXPLICIT',
    ruleType: ClassificationRuleType.FALLBACK,
    suggestedAccountTitle: MISC_EXPENSE_ACCOUNT_TITLE,
    suggestedSubAccountTitle: MISC_EXPENSE_SUB_ACCOUNT_TITLE,
    suggestedVatStatus: suggestVatForProofSource(input.sourceType),
    confidence: ClassificationConfidence.MEDIUM,
    requiresReview: false,
    fallbackTier: FallbackTier.MISC_LAST_RESORT,
    matchedKeywords: MISC_KEYWORDS,
  });
}
