import { VatFilingKind, VatFilingStatus } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';
import {
  assertCanUpdateProvisionalAssessmentTax,
  normalizeProvisionalAssessmentTax,
} from './vat-provisional-assessment.util';

describe('vat-provisional-assessment.util', () => {
  it('금액 정규화', () => {
    expect(normalizeProvisionalAssessmentTax(871_000)).toBe(871_000);
    expect(normalizeProvisionalAssessmentTax('871000')).toBe(871_000);
    expect(normalizeProvisionalAssessmentTax(0)).toBe(0);
  });

  it('음수·비숫자 거부', () => {
    expect(() => normalizeProvisionalAssessmentTax(-1)).toThrow(AppException);
    expect(() => normalizeProvisionalAssessmentTax('abc')).toThrow(AppException);
  });

  it('확정 신고만 허용', () => {
    expect(() =>
      assertCanUpdateProvisionalAssessmentTax({
        kind: VatFilingKind.PROVISIONAL_H1,
        status: VatFilingStatus.REVIEWING,
        preparedAt: new Date(),
      }),
    ).toThrow(AppException);
  });

  it('prepare 전 거부', () => {
    expect(() =>
      assertCanUpdateProvisionalAssessmentTax({
        kind: VatFilingKind.FINAL_H1,
        status: VatFilingStatus.NOT_STARTED,
        preparedAt: null,
      }),
    ).toThrow(AppException);
  });
});
