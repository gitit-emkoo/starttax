import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  GreyQuestionType,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import { ClassificationRuleEngineService } from './classification-rule-engine.service';

describe('ClassificationRuleEngineService (Phase A)', () => {
  const engine = new ClassificationRuleEngineService();
  const card = TransactionSourceType.CARD_CSV;

  it('T1: 스타벅스 8천 → 복리후생/간식대, 무질문', () => {
    const r = engine.classify({
      merchantName: '스타벅스 강남점',
      sourceType: card,
      amount: 8000,
    });
    expect(r.matchedRuleId).toBe('RULE_CAFE_SMALL_DEFAULT');
    expect(r.suggestedAccountTitle).toBe('복리후생비');
    expect(r.suggestedSubAccountTitle).toBe('간식대');
    expect(r.requiresReview).toBe(false);
    expect(r.fallbackTier).toBe(FallbackTier.CATEGORY_INFERRED);
  });

  it('T2: 식당 1.2만 → 복리후생/식대, 무질문', () => {
    const r = engine.classify({
      merchantName: '성북동왕돈까스',
      sourceType: card,
      amount: 12000,
    });
    expect(r.matchedRuleId).toBe('RULE_MEAL_SMALL_DEFAULT');
    expect(r.suggestedAccountTitle).toBe('복리후생비');
    expect(r.suggestedSubAccountTitle).toBe('식대');
    expect(r.requiresReview).toBe(false);
  });

  it('T3: 식당 7만 → threshold 질문 (식대 vs 회식)', () => {
    const r = engine.classify({
      merchantName: '한식당 명동점',
      sourceType: card,
      amount: 70000,
    });
    expect(r.matchedRuleId).toBe('RULE_MEAL_HIGH_AMOUNT_QUESTION');
    expect(r.requiresReview).toBe(true);
    expect(r.promptText).toBe('직원 식대인가요, 회식인가요?');
    expect(r.reviewReason).toBe('meal_over_threshold');
  });

  it('T4: 편의점 6천 → 복리후생/기타복리후생, 무질문', () => {
    const r = engine.classify({
      merchantName: '우리동네편의점',
      sourceType: card,
      amount: 6000,
    });
    expect(r.matchedRuleId).toBe('RULE_CONVENIENCE_SMALL_DEFAULT');
    expect(r.suggestedSubAccountTitle).toBe('기타복리후생');
    expect(r.requiresReview).toBe(false);
  });

  it('T5a: 마트 8만 → 무질문', () => {
    const r = engine.classify({
      merchantName: '이마트 성북점',
      sourceType: card,
      amount: 80000,
    });
    expect(r.matchedRuleId).toBe('RULE_MART_SMALL_DEFAULT');
    expect(r.requiresReview).toBe(false);
  });

  it('T5b: 마트 12만 → 소모품 vs 비품 질문', () => {
    const r = engine.classify({
      merchantName: '홈플러스 강남점',
      sourceType: card,
      amount: 120000,
    });
    expect(r.matchedRuleId).toBe('RULE_MART_HIGH_AMOUNT_QUESTION');
    expect(r.requiresReview).toBe(true);
    expect(r.reviewReason).toBe('mart_over_threshold');
  });

  it('T6: 22시 배달 → 야근식대', () => {
    const r = engine.classify({
      merchantName: '배달의민족',
      sourceType: card,
      amount: 25000,
      transactionHour: 22,
    });
    expect(r.matchedRuleId).toBe('RULE_DELIVERY_LATE_NIGHT');
    expect(r.suggestedSubAccountTitle).toBe('야근식대');
    expect(r.requiresReview).toBe(false);
    expect(r.fallbackTier).toBe(FallbackTier.TIME_INFERRED);
  });

  it('T7: AWS USD merchant → WL_AWS (화이트리스트 우선)', () => {
    const r = engine.classify({
      merchantName: 'AWS Amazon Web Services USD',
      sourceType: card,
      amount: 150000,
    });
    expect(r.matchedRuleId).toBe('WL_AWS');
    expect(r.suggestedAccountTitle).toBe('지급수수료');
    expect(r.suggestedSubAccountTitle).toBe('서버비');
    expect(r.ruleType).toBe(ClassificationRuleType.WHITELIST);
    expect(r.requiresReview).toBe(false);
    expect(r.confidence).toBe(ClassificationConfidence.HIGH);
  });

  it('T8: 미매칭 → 확인 질문 (NOT defense 무질문)', () => {
    const r = engine.classify({
      merchantName: '알수없는로컬상점XYZ',
      sourceType: card,
      amount: 3000,
    });
    expect(r.matchedRuleId).toBe('RULE_UNKNOWN_MERCHANT_QUESTION');
    expect(r.requiresReview).toBe(true);
    expect(r.promptText).toContain('비용');
    expect(r.greyQuestionType).toBe(GreyQuestionType.INTENT_PURPOSE);
    expect(r.suggestedAccountTitle).not.toBe('잡비');
  });

  it('T9: 종량제봉투 → 잡비 (MISC_LAST_RESORT)', () => {
    const r = engine.classify({
      merchantName: '종량제봉투 구매',
      sourceType: card,
      amount: 500,
    });
    expect(r.matchedRuleId).toBe('RULE_MISC_EXPENSE_EXPLICIT');
    expect(r.suggestedAccountTitle).toBe('잡비');
    expect(r.fallbackTier).toBe(FallbackTier.MISC_LAST_RESORT);
    expect(r.requiresReview).toBe(false);
  });

  it('T10: GS25 → whitelist, no question', () => {
    const r = engine.classify({
      merchantName: 'GS25동탄스페이스점',
      sourceType: card,
      amount: 4500,
    });
    expect(r.matchedRuleId).toBe('WL_GS25');
    expect(r.requiresReview).toBe(false);
  });

  it('T11: 쿠팡비즈 → whitelist, no question', () => {
    const r = engine.classify({
      merchantName: '쿠팡비즈',
      sourceType: card,
      amount: 10000,
    });
    expect(r.matchedRuleId).toBe('WL_COUPANG_BIZ');
    expect(r.requiresReview).toBe(false);
  });

  it('T12: 주유소 → 여비교통비/출장교통, 승용 기본 불공제', () => {
    const r = engine.classify({
      merchantName: '안양동주유소',
      sourceType: card,
      amount: 30000,
    });
    expect(r.matchedRuleId).toBe('RULE_TRAVEL_FUEL');
    expect(r.suggestedAccountTitle).toBe('여비교통비');
    expect(r.suggestedSubAccountTitle).toBe('출장교통');
    expect(r.suggestedVatStatus).toBe(VatStatus.NON_DEDUCTIBLE);
    expect(r.requiresReview).toBe(false);
  });

  it('T12b: 주차장 → 여비교통비/주차비, 공제', () => {
    const r = engine.classify({
      merchantName: '와이어블주차장',
      sourceType: card,
      amount: 40000,
    });
    expect(r.matchedRuleId).toBe('RULE_TRAVEL_PARKING');
    expect(r.suggestedSubAccountTitle).toBe('주차비');
    expect(r.suggestedVatStatus).toBe(VatStatus.DEDUCTIBLE);
  });

  it('T13: 현대아울렛 → 식사/물품 확인 질문', () => {
    const r = engine.classify({
      merchantName: '현대아울렛김포점',
      sourceType: card,
      amount: 88400,
    });
    expect(r.matchedRuleId).toBe('RULE_RETAIL_AMBIGUOUS');
    expect(r.requiresReview).toBe(true);
    expect(r.promptText).toContain('식사');
  });
});
