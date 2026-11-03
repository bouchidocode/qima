/** Display rounding step for prices (CLAUDE.md: round displayed prices to the nearest 500 MAD). */
export const DISPLAY_ROUNDING_MAD = 500;

export function roundForDisplay(mad: number, step: number = DISPLAY_ROUNDING_MAD): number {
  return Math.round(mad / step) * step;
}
