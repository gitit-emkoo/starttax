export interface NormalizedMerchant {
  original: string;
  /** 공백·법인접두어 정리 후 표시용 */
  display: string;
  /** 키워드/alias 매칭용 (대문자, 공백 제거) */
  compact: string;
  /** alias registry canonical key (없으면 null) */
  canonical: string | null;
}
