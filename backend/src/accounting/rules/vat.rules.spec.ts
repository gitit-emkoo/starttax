import { VatStatus } from '@prisma/client';
import { assertAccountVatNotConflict } from '../../common/validators/vat-account-conflict.validator';
import { resolveVatForAccountLine } from './vat.rules';

describe('vat.rules (여비교통비)', () => {
  it('주차비 → DEDUCTIBLE', () => {
    expect(
      resolveVatForAccountLine(
        '여비교통비',
        '주차비',
        VatStatus.NON_DEDUCTIBLE,
      ),
    ).toBe(VatStatus.DEDUCTIBLE);
    assertAccountVatNotConflict('여비교통비', VatStatus.DEDUCTIBLE, '주차비');
  });

  it('택시 → NON_DEDUCTIBLE', () => {
    expect(
      resolveVatForAccountLine('여비교통비', '택시', VatStatus.DEDUCTIBLE),
    ).toBe(VatStatus.NON_DEDUCTIBLE);
  });

  it('출장교통(주유 등) — 룰 제안값 유지', () => {
    expect(
      resolveVatForAccountLine(
        '여비교통비',
        '출장교통',
        VatStatus.NON_DEDUCTIBLE,
      ),
    ).toBe(VatStatus.NON_DEDUCTIBLE);
    expect(
      resolveVatForAccountLine(
        '여비교통비',
        '출장교통',
        VatStatus.DEDUCTIBLE,
      ),
    ).toBe(VatStatus.DEDUCTIBLE);
  });
});
