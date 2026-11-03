import { describe, expect, it } from 'vitest';
import { formatMAD, formatNumber } from './i18n';

describe('price display', () => {
  it('rounds to the nearest 500 MAD with space thousands separators', () => {
    expect(formatMAD(81_374, 'fr').replace(/\s/g, ' ')).toBe('81 500 MAD');
    expect(formatMAD(81_200, 'ar').replace(/\s/g, ' ')).toBe('81 000 درهم');
  });

  it('formats signed numbers with Latin digits', () => {
    expect(formatNumber(-54_500, { signDisplay: 'exceptZero' }).replace(/\s/g, ' ')).toBe(
      '-54 500',
    );
  });
});
