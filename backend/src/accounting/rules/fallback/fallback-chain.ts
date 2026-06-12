import { ClassificationInput, ClassificationRuleResult } from '../classification.types';
import { BLACKLIST_RULES } from '../blacklist/blacklist.rules';
import { inferCategoryRule } from '../category/category-inference.rules';
import { inferRetailAmbiguousRule, matchUnknownMerchantQuestion } from '../category/retail-ambiguous.rules';
import { inferTravelRule } from '../category/travel-inference.rules';
import { matchExplicitMiscExpense } from './misc-expense.rules';
import { normalizeMerchant } from '../merchant/merchant-normalizer';
import {
  noopOutOfScopeDetector,
  OutOfScopeDetector,
} from '../out-of-scope/out-of-scope.types';
import { WHITELIST_RULES } from '../whitelist/whitelist.rules';

export function classifyWithFallbackChain(
  input: ClassificationInput,
  outOfScopeDetector: OutOfScopeDetector = noopOutOfScopeDetector,
): ClassificationRuleResult {
  const merchant = normalizeMerchant(input.merchantName);

  for (const rule of WHITELIST_RULES) {
    const hit = rule(merchant, input);
    if (hit) return hit;
  }

  for (const rule of BLACKLIST_RULES) {
    const hit = rule(merchant);
    if (hit) return hit;
  }

  const travel = inferTravelRule(merchant);
  if (travel) return travel;

  const retailAmbiguous = inferRetailAmbiguousRule(merchant);
  if (retailAmbiguous) return retailAmbiguous;

  const category = inferCategoryRule(input, merchant);
  if (category) return category;

  const misc = matchExplicitMiscExpense(input, merchant);
  if (misc) return misc;

  const oos = outOfScopeDetector.detect(input.merchantName, input.amount);
  if (oos) {
    // Phase C: map to temporary accounts
  }

  return matchUnknownMerchantQuestion(merchant);
}

export { normalizeMerchant };
