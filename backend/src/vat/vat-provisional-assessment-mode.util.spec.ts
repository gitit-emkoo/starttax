import { VatFilingKind } from '@prisma/client';
import {
  buildProvisionalAssessmentGuide,
  resolvePriorFinalFilingKey,
  VAT_PROVISIONAL_ASSESSMENT_MIN_COLLECTION,
} from './vat-provisional-assessment-mode.util';

describe('vat-provisional-assessment-mode.util', () => {
  it('KWCC 2024.4 — 직전 2기 납부 1,742,000 → PAY 871,000', () => {
    const guide = buildProvisionalAssessmentGuide(1_742_000);
    expect(guide.mode).toBe('PAY');
    expect(guide.suggestedNoticeTax).toBe(871_000);
  });

  it('KWCC 2024.10 — 직전 1기 환급 → WAIVED', () => {
    const guide = buildProvisionalAssessmentGuide(-533_874);
    expect(guide.mode).toBe('WAIVED');
    expect(guide.suggestedNoticeTax).toBe(0);
  });

  it('50%가 50만 미만이면 WAIVED', () => {
    const priorPaid = VAT_PROVISIONAL_ASSESSMENT_MIN_COLLECTION * 2 - 2;
    const guide = buildProvisionalAssessmentGuide(priorPaid);
    expect(guide.mode).toBe('WAIVED');
  });

  it('FILED 없음 → UNKNOWN', () => {
    expect(buildProvisionalAssessmentGuide(null).mode).toBe('UNKNOWN');
  });

  it('prior final filing key — 1기 예정은 전년 2기 확정', () => {
    expect(resolvePriorFinalFilingKey(VatFilingKind.PROVISIONAL_H1, 2024)).toEqual({
      priorKind: VatFilingKind.FINAL_H2,
      priorTaxYear: 2023,
    });
  });

  it('prior final filing key — 2기 예정은 당해 1기 확정', () => {
    expect(resolvePriorFinalFilingKey(VatFilingKind.PROVISIONAL_H2, 2024)).toEqual({
      priorKind: VatFilingKind.FINAL_H1,
      priorTaxYear: 2024,
    });
  });
});
