import {
  GreyQuestionType,
  ReviewAnswerValue,
  VatStatus,
} from '@prisma/client';
import { assertAccountVatNotConflict } from '../../common/validators/vat-account-conflict.validator';
import { mapAnswerToAccountVat, resolveReviewAnswerMapping } from './greylist-question.rules';

describe('greylist-question INTENT_PURPOSE', () => {
  it('maps parking intent to 여비교통비/주차비 + DEDUCTIBLE', () => {
    const mapped = mapAnswerToAccountVat(
      GreyQuestionType.INTENT_PURPOSE,
      ReviewAnswerValue.PURPOSE_PARKING_TOLL,
    );
    expect(mapped).toEqual({
      accountTitle: '여비교통비',
      subAccountTitle: '주차비',
      vatStatus: VatStatus.DEDUCTIBLE,
    });
    assertAccountVatNotConflict(
      mapped!.accountTitle,
      mapped!.vatStatus,
      mapped!.subAccountTitle,
    );
  });

  it('maps travel intent to 출장교통 + NON_DEDUCTIBLE (여객운송)', () => {
    const mapped = mapAnswerToAccountVat(
      GreyQuestionType.INTENT_PURPOSE,
      ReviewAnswerValue.PURPOSE_TRAVEL_TRANSPORT,
    );
    expect(mapped?.subAccountTitle).toBe('출장교통');
    expect(mapped?.vatStatus).toBe(VatStatus.NON_DEDUCTIBLE);
  });

  it('maps legacy RETAIL_AMBIGUOUS + PURPOSE answer via intent fallback', () => {
    const mapped = resolveReviewAnswerMapping(
      GreyQuestionType.RETAIL_AMBIGUOUS,
      ReviewAnswerValue.PURPOSE_PARKING_TOLL,
    );
    expect(mapped?.accountTitle).toBe('여비교통비');
    expect(mapped?.subAccountTitle).toBe('주차비');
    expect(mapped?.vatStatus).toBe(VatStatus.DEDUCTIBLE);
  });
});
