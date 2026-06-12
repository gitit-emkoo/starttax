import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  VatStatus,
} from '@prisma/client';
import { ClassificationRuleResult } from '../classification.types';
import { NormalizedMerchant } from '../merchant/merchant-normalizer.types';
import { matchByKeywords } from '../registry/rule-match.utils';

/** 확정 성격 거래 (명시 접대 키워드) */
export const BLACKLIST_RULES: ((m: NormalizedMerchant) => ClassificationRuleResult | null)[] =
  [
    (merchant) =>
      matchByKeywords(
        merchant,
        'BL_ENTERTAINMENT',
        ClassificationRuleType.BLACKLIST,
        ['접대', '유흥'],
        '접대비',
        '식사접대',
        VatStatus.NON_DEDUCTIBLE,
        ClassificationConfidence.HIGH,
        false,
        FallbackTier.MATCHED,
      ),
  ];
