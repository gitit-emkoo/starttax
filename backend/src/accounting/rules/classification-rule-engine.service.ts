import { Injectable } from '@nestjs/common';
import { GreyQuestionType } from '@prisma/client';
import { ClassificationInput, ClassificationRuleResult } from './classification.types';
import { classifyWithFallbackChain } from './fallback/fallback-chain';
import { resolveVatForAccountLine } from './vat.rules';

@Injectable()
export class ClassificationRuleEngineService {
  classify(input: ClassificationInput): ClassificationRuleResult {
    return this.finalize(classifyWithFallbackChain(input));
  }

  private finalize(result: ClassificationRuleResult): ClassificationRuleResult {
    const suggestedVatStatus = resolveVatForAccountLine(
      result.suggestedAccountTitle,
      result.suggestedSubAccountTitle,
      result.suggestedVatStatus,
    );
    return { ...result, suggestedVatStatus };
  }

  toGreyQuestionType(result: ClassificationRuleResult): GreyQuestionType {
    if (result.greyQuestionType) {
      return result.greyQuestionType;
    }
    return GreyQuestionType.MARKET_PURCHASE;
  }
}
