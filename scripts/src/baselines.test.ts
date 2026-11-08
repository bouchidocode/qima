import { describe, expect, it } from 'vitest';
import { remarkAutoValue } from './baselines';

describe('remarkAutoValue', () => {
  it("reproduces the video's worked example (Seat Leon 2015, 270 000 MAD, 139 000 km)", () => {
    expect(remarkAutoValue(270_000, 2015, '2026-01-10', 139_000)).toBe(161_200);
  });

  it('has no age loss in the registration year and 5 % after one year', () => {
    expect(remarkAutoValue(200_000, 2026, '2026-06-01', 0)).toBe(200_000);
    expect(remarkAutoValue(200_000, 2025, '2026-06-01', 0)).toBe(190_000);
  });

  it('never returns zero or a negative price', () => {
    expect(remarkAutoValue(80_000, 1990, '2026-06-01', 500_000)).toBe(1);
  });
});
