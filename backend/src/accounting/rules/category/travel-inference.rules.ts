import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  VatStatus,
} from '@prisma/client';
import { ClassificationRuleResult, withDisplayLabel } from '../classification.types';
import { compactIncludes } from '../merchant/merchant-normalizer';
import { NormalizedMerchant } from '../merchant/merchant-normalizer.types';

const FUEL_KEYWORDS = [
  '주유소',
  '주유',
  'GS칼텍스',
  'GSCALTEX',
  'SK에너지',
  'SKENERGY',
  'S-OIL',
  'SOIL',
  'HD현대오일',
  'HYUNDAIOIL',
  '현대오일',
  '에너지',
  'ENERGY',
  '알뜰주유',
];

const HIPASS_KEYWORDS = ['하이패스', 'HIPASS', '하이웨이', '톨게이트', 'TOLL'];

const PARKING_KEYWORDS = ['주차', 'PARKING', '파킹', '주차장'];

function travelAuto(
  ruleId: string,
  subAccountTitle: string,
  keywords: string[],
  vatStatus: VatStatus = VatStatus.NON_DEDUCTIBLE,
): ClassificationRuleResult {
  return withDisplayLabel({
    matchedRuleId: ruleId,
    ruleType: ClassificationRuleType.FALLBACK,
    suggestedAccountTitle: '여비교통비',
    suggestedSubAccountTitle: subAccountTitle,
    suggestedVatStatus: vatStatus,
    confidence: ClassificationConfidence.HIGH,
    requiresReview: false,
    fallbackTier: FallbackTier.CATEGORY_INFERRED,
    matchedKeywords: keywords,
  });
}

/** 소형법인 MVP — 주유·하이패스·주차 무질문 자동 확정 */
export function inferTravelRule(merchant: NormalizedMerchant): ClassificationRuleResult | null {
  if (compactIncludes(merchant, FUEL_KEYWORDS)) {
    return travelAuto('RULE_TRAVEL_FUEL', '출장교통', ['fuel']);
  }
  if (compactIncludes(merchant, HIPASS_KEYWORDS)) {
    return travelAuto('RULE_TRAVEL_HIPASS', '하이패스', ['hipass']);
  }
  if (compactIncludes(merchant, PARKING_KEYWORDS)) {
    return travelAuto('RULE_TRAVEL_PARKING', '주차비', ['parking'], VatStatus.DEDUCTIBLE);
  }
  return null;
}
