/** docs/30 §6-2 */
export const VatEligibilityStatus = {
  SELF_SERVE_AVAILABLE: 'SELF_SERVE_AVAILABLE',
  NEED_DATA_COMPLETION: 'NEED_DATA_COMPLETION',
  NEED_EXPERT_REVIEW: 'NEED_EXPERT_REVIEW',
  PROVISIONAL_ASSESSMENT_ONLY: 'PROVISIONAL_ASSESSMENT_ONLY',
} as const;

export type VatEligibilityStatus =
  (typeof VatEligibilityStatus)[keyof typeof VatEligibilityStatus];

export type VatProvisionalAssessmentMode = 'PAY' | 'WAIVED' | 'UNKNOWN';

export type VatProvisionalAssessmentGuide = {
  mode: VatProvisionalAssessmentMode;
  priorFinalPayableTax: number | null;
  suggestedNoticeTax: number | null;
};

export type VatEligibilityResult = {
  status: VatEligibilityStatus;
  reasons: string[];
  /** `PROVISIONAL_ASSESSMENT_ONLY` 일 때만 (docs/30 §6-5) */
  provisionalAssessment?: VatProvisionalAssessmentGuide;
};
