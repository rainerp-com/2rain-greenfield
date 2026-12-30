/** A day of the calendar as every page writes it: `2026-12-29` is Dec 29, 2026.
 * Anything that is no such day is shown as it is. */
export function dayText(day: string): string {
  const at = /^\d{4}-\d{2}-\d{2}$/u.test(day)
    ? Date.parse(`${day}T00:00:00Z`)
    : NaN;
  return Number.isNaN(at)
    ? day
    : new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeZone: 'UTC',
      }).format(at);
}
