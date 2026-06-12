import { formatAccountSettlementLine } from './settlement-display.util';

describe('formatAccountSettlementLine', () => {
  it('복리후생비 + 식대', () => {
    expect(formatAccountSettlementLine('복리후생비', '식대')).toBe('복리후생-식대');
  });

  it('복리후생비 + 기타복리후생', () => {
    expect(formatAccountSettlementLine('복리후생비', '기타복리후생')).toBe(
      '복리후생-기타복리후생',
    );
  });

  it('지급수수료 + 서버비', () => {
    expect(formatAccountSettlementLine('지급수수료', '서버비')).toBe(
      '지급수수료-서버비',
    );
  });
});
