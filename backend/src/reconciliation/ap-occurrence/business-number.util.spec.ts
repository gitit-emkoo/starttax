import {
  formatBusinessNumber,
  normalizeBusinessNumber,
} from './business-number.util';

describe('normalizeBusinessNumber', () => {
  it('하이픈 포함 10자리 → 숫자만', () => {
    expect(normalizeBusinessNumber('123-45-67890')).toBe('1234567890');
  });

  it('10자리 미만 → null', () => {
    expect(normalizeBusinessNumber('123456789')).toBeNull();
  });

  it('빈 값 → null', () => {
    expect(normalizeBusinessNumber('')).toBeNull();
    expect(normalizeBusinessNumber(null)).toBeNull();
  });
});

describe('formatBusinessNumber', () => {
  it('표시용 하이픈 포맷', () => {
    expect(formatBusinessNumber('1234567890')).toBe('123-45-67890');
  });
});
