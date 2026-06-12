import {
  ClassificationConfidence,
  ClassificationRuleType,
  FallbackTier,
  GreyQuestionType,
  TransactionSourceType,
  VatStatus,
} from '@prisma/client';
import { getDisplayLabel } from '../chart-of-accounts/chart-of-accounts.registry';

export interface ClassificationInput {
  merchantName: string;
  sourceType: TransactionSourceType;
  amount: number;
  /** rawPayload 등에서 추출한 거래 시각(시), 없으면 undefined */
  transactionHour?: number;
}

export interface ClassificationRuleResult {
  matchedRuleId: string;
  ruleType: ClassificationRuleType;
  suggestedAccountTitle: string;
  suggestedSubAccountTitle: string;
  suggestedVatStatus: VatStatus;
  suggestedAccountDisplayLabel: string;
  confidence: ClassificationConfidence;
  requiresReview: boolean;
  fallbackTier: FallbackTier;
  matchedKeywords?: string[];
  reviewReason?: string;
  greyQuestionType?: GreyQuestionType;
  promptText?: string;
}

export interface AnswerMappingResult {
  accountTitle: string;
  subAccountTitle: string;
  vatStatus: VatStatus;
  entertainmentViolation?: boolean;
  requiresReceipt?: boolean;
}

export function withDisplayLabel(
  result: Omit<ClassificationRuleResult, 'suggestedAccountDisplayLabel'>,
): ClassificationRuleResult {
  return {
    ...result,
    suggestedAccountDisplayLabel: getDisplayLabel(
      result.suggestedAccountTitle,
      result.suggestedSubAccountTitle,
    ),
  };
}
