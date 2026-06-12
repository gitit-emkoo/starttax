import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  VatStatus,
} from '@prisma/client';
import { ClassificationInput, ClassificationRuleResult } from '../classification.types';
import { NormalizedMerchant } from '../merchant/merchant-normalizer.types';
import { matchByKeywords } from '../registry/rule-match.utils';

const WL = (
  ruleId: string,
  keywords: string[],
  accountTitle: string,
  subAccountTitle: string,
  vatStatus: VatStatus = VatStatus.DEDUCTIBLE,
  canonical?: string,
) => {
  return (
    merchant: NormalizedMerchant,
    _input: ClassificationInput,
  ): ClassificationRuleResult | null =>
    matchByKeywords(
      merchant,
      ruleId,
      ClassificationRuleType.WHITELIST,
      keywords,
      accountTitle,
      subAccountTitle,
      vatStatus,
      ClassificationConfidence.HIGH,
      false,
      FallbackTier.MATCHED,
      { canonical },
    );
};

/** 우선순위: 위에서 아래 — 화이트리스트는 외화 감지보다 우선 */
export const WHITELIST_RULES: ((
  m: NormalizedMerchant,
  input: ClassificationInput,
) => ClassificationRuleResult | null)[] = [
  WL('WL_KT', ['KT', '케이티'], '통신비', '사무실인터넷', VatStatus.DEDUCTIBLE, 'KT'),
  WL('WL_SKT', ['SKT', 'SK텔레콤'], '통신비', '사무실인터넷', VatStatus.DEDUCTIBLE, 'SKT'),
  WL('WL_LGU', ['LGU', '유플러스'], '통신비', '사무실인터넷', VatStatus.DEDUCTIBLE, 'LGUPLUS'),

  WL('WL_AWS', ['AWS', 'AMAZONWEB'], '지급수수료', '서버비', VatStatus.DEDUCTIBLE, 'AWS'),
  WL('WL_NHN_CLOUD', ['NHNCLOUD', 'NHN클라우드'], '지급수수료', '서버비', VatStatus.DEDUCTIBLE, 'NHNCLOUD'),
  WL(
    'WL_NAVER_CLOUD',
    ['NAVERCLOUD', '네이버클라우드'],
    '지급수수료',
    '서버비',
    VatStatus.DEDUCTIBLE,
    'NAVERCLOUD',
  ),
  WL('WL_NOTION', ['NOTION', '노션'], '지급수수료', 'SaaS', VatStatus.DEDUCTIBLE, 'NOTION'),
  WL('WL_SLACK', ['SLACK'], '지급수수료', 'SaaS', VatStatus.DEDUCTIBLE, 'SLACK'),
  WL('WL_FIGMA', ['FIGMA', '피그마'], '지급수수료', 'SaaS', VatStatus.DEDUCTIBLE, 'FIGMA'),
  WL('WL_GITHUB', ['GITHUB'], '지급수수료', 'SaaS', VatStatus.DEDUCTIBLE, 'GITHUB'),
  WL('WL_OPENAI', ['OPENAI', 'CHATGPT'], '지급수수료', 'SaaS', VatStatus.DEDUCTIBLE, 'OPENAI'),

  WL(
    'WL_GOOGLE_ADS',
    ['GOOGLEADS', 'GOOGLEAD', '구글광고'],
    '광고선전비',
    '검색광고',
    VatStatus.DEDUCTIBLE,
    'GOOGLEADS',
  ),
  WL(
    'WL_META_ADS',
    ['METAADS', 'FACEBOOKAD', '페이스북광고'],
    '광고선전비',
    'SNS광고',
    VatStatus.OUT_OF_SCOPE,
    'METAADS',
  ),
  WL(
    'WL_NAVER_ADS',
    ['NAVERADS', '네이버광고'],
    '광고선전비',
    '검색광고',
    VatStatus.DEDUCTIBLE,
    'NAVERADS',
  ),
  WL(
    'WL_KAKAO_ADS',
    ['KAKAOADS', '카카오광고'],
    '광고선전비',
    'SNS광고',
    VatStatus.DEDUCTIBLE,
    'KAKAOADS',
  ),

  WL(
    'WL_COUPANG_BIZ',
    ['COUPANGBIZ', '쿠팡비즈'],
    '사무용품비',
    '사무용품',
    VatStatus.DEDUCTIBLE,
    'COUPANG_BIZ',
  ),
  WL('WL_TODAYHOUSE_BIZ', ['오늘의집비즈', 'TODAYHOUSE'], '사무용품비', '사무용품'),
  WL('WL_ALADIN', ['알라딘', 'ALADIN'], '도서인쇄비', '도서'),
  WL('WL_KYOBO', ['교보문고', 'KYOBO'], '도서인쇄비', '도서'),

  WL('WL_KTX', ['KTX', '코레일', 'SRT'], '여비교통비', 'KTX/SRT', VatStatus.NON_DEDUCTIBLE),
  WL('WL_BUS', ['고속버스', '시외버스'], '여비교통비', '고속버스', VatStatus.NON_DEDUCTIBLE),
  WL('WL_TAXI', ['택시', '카카오T', '타다', 'UBER'], '여비교통비', '택시', VatStatus.NON_DEDUCTIBLE),

  WL(
    'WL_GS25',
    ['GS25', '지에스25'],
    '복리후생비',
    '기타복리후생',
    VatStatus.DEDUCTIBLE,
    'GS25',
  ),
  WL('WL_CU', ['CU', '씨유'], '복리후생비', '기타복리후생', VatStatus.DEDUCTIBLE, 'CU'),
  WL('WL_EMART24', ['이마트24', 'EMART24'], '복리후생비', '기타복리후생'),
  WL('WL_7ELEVEN', ['세븐일레븐', '7ELEVEN'], '복리후생비', '기타복리후생'),

  WL('WL_KEPCO', ['한국전력', 'KEPCO'], '수도광열비', '전기요금'),
];
