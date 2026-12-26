/**
 * LOST-SAYS-1: a moment in a sentence, as the company's own calendar reads it.
 * The one place that puts a stored instant into words. Without a calendar the
 * words say that they are UTC: nobody then takes them for the company's day.
 */
const calendarDay = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(at);
const clock = (at: Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).format(at);

/** "3 December 2026", the day it is there at that moment. */
export function companyDayWords(instant: string, zone: string | null): string {
  const at = new Date(instant);
  if (!Number.isFinite(at.getTime())) return instant;
  return `${calendarDay(at, zone ?? 'UTC')}${zone ? '' : ' (UTC)'}`;
}

/** "3 December 2026, 14:05". */
export function companyMomentWords(
  instant: string,
  zone: string | null,
): string {
  const at = new Date(instant);
  if (!Number.isFinite(at.getTime())) return instant;
  return `${calendarDay(at, zone ?? 'UTC')}, ${clock(at, zone ?? 'UTC')}${zone ? '' : ' UTC'}`;
}

/**
 * The end of a closed time. One that ends with a day of the company is that
 * day: `boundary` is the hour its days begin ("00:00:00", or "04:00:00" where
 * a night still counts to the day before). Any other is told to the minute, so
 * no day is called closed that is only partly so.
 */
export function closedThroughWords(
  instant: string,
  zone: string | null,
  boundary = '00:00',
): string {
  const at = new Date(instant);
  if (!zone || !Number.isFinite(at.getTime()))
    return companyMomentWords(instant, zone);
  const next = new Date(at.getTime() + 60_000);
  if (clock(next, zone) !== boundary.slice(0, 5))
    return companyMomentWords(instant, zone);
  const [hours, minutes] = boundary.split(':').map(Number);
  // Twelve hours before the hour its days begin is noon of the day that ends
  // there, or an hour beside it in a night that changes the clock.
  return calendarDay(
    new Date(
      at.getTime() - ((hours ?? 0) * 60 + (minutes ?? 0) + 12 * 60) * 60_000,
    ),
    zone,
  );
}
