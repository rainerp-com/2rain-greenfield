/**
 * SDG-S4: a time of day -- a wall-clock time at the place, with no date and
 * no zone, never converted. A person enters and reads it as HH:MM on a
 * 24-hour clock; it is stored in the canonical second-precision time field
 * (`time(0) without time zone`) with zero seconds, so it sorts as a time.
 */

/** The owner-facing sentence for a value that is not a time of day. */
export const TIME_OF_DAY_REFUSAL =
  'Enter a time of day as HH:MM on a 24-hour clock, such as 07:00 or 17:30.';

/**
 * The stored value of an entered time of day, or null when it is not one.
 * `07:00` and the stored spelling `07:00:00` are admitted; an hour past 23, a
 * minute past 59, seconds other than zero and any other spelling are not.
 */
export function timeOfDayStoredValue(entered: string): string | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/u.exec(entered.trim());
  return match ? `${match[1]}:${match[2]}:00` : null;
}

/** A stored time of day as a person reads it: HH:MM, else unchanged. */
export function timeOfDayText(stored: string): string {
  const match = /^(\d{2}:\d{2}):00$/u.exec(stored);
  return match ? match[1]! : stored;
}
