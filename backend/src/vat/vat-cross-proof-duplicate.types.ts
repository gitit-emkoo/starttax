export const VatCrossProofDuplicateSeverity = {
  BLOCKING: 'BLOCKING',
  WARNING: 'WARNING',
} as const;

export type VatCrossProofDuplicateSeverity =
  (typeof VatCrossProofDuplicateSeverity)[keyof typeof VatCrossProofDuplicateSeverity];

export const VatCrossProofDuplicateAction = {
  KEEP_AP_EXCLUDE_CARD: 'KEEP_AP_EXCLUDE_CARD',
  KEEP_BOTH: 'KEEP_BOTH',
} as const;

export type VatCrossProofDuplicateAction =
  (typeof VatCrossProofDuplicateAction)[keyof typeof VatCrossProofDuplicateAction];

export type VatCrossProofDuplicateCandidate = {
  pairKey: string;
  apTransactionId: string;
  cardTransactionId: string;
  severity: VatCrossProofDuplicateSeverity;
  apTransactionDate: string;
  cardTransactionDate: string;
  apMerchantName: string;
  cardMerchantName: string;
  apSupplyAmount: number;
  cardSupplyAmount: number;
  apVatAmount: number;
  cardVatAmount: number;
  vendorId: string | null;
  matchReason: 'VENDOR_ID' | 'VENDOR_TRADE_NAME' | 'MERCHANT_NAME';
  recommendedAction: typeof VatCrossProofDuplicateAction.KEEP_AP_EXCLUDE_CARD;
  resolution: VatCrossProofDuplicateResolution | null;
};

export type VatCrossProofDuplicateResolution = {
  pairKey: string;
  apTransactionId: string;
  cardTransactionId: string;
  action: VatCrossProofDuplicateAction;
  resolvedAt: string;
  resolvedByUserId: string;
};

export type VatCrossProofDuplicateAssessment = {
  candidates: VatCrossProofDuplicateCandidate[];
  pendingBlockingCount: number;
  pendingWarningCount: number;
  /** 미해결 BLOCKING — (15) 집계에서 자동 제외된 카드 건수 */
  autoExcludedBlockingCount: number;
  excludedCardTransactionIds: string[];
};
