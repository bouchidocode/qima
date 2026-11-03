/** Today in Morocco, YYYY-MM-DD. */
export function moroccoDate(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Africa/Casablanca' });
}
