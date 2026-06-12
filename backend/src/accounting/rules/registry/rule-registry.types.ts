import { ClassificationRuleResult } from '../classification.types';
import { NormalizedMerchant } from '../merchant/merchant-normalizer.types';

export type RuleMatcher = (
  merchant: NormalizedMerchant,
) => ClassificationRuleResult | null;
