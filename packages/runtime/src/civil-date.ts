import { SavedDateTimeSchema } from '@north-star/canonical-model';

export type CompanyCivilDays = ReadonlyMap<
  number,
  { day: string; start: string }
>;

export function utcCivilDays(
  at: Date,
  offsets: readonly number[],
): CompanyCivilDays {
  return new Map(
    offsets.map((offset) => {
      const midnight = new Date(at);
      midnight.setUTCHours(0, 0, 0, 0);
      midnight.setUTCDate(midnight.getUTCDate() + offset);
      const start = midnight.toISOString();
      return [offset, { day: start.slice(0, 10), start }];
    }),
  );
}

/** A civil entry already names its day. An instant belongs to the company's calendar at that instant. */
export async function pricingCivilDay(
  value: unknown,
  calendarAt: (instant: Date) => Promise<CompanyCivilDays | undefined>,
): Promise<string | undefined> {
  const entered =
    typeof value === 'string'
      ? value
      : SavedDateTimeSchema.safeParse(value).data?.instant;
  if (!entered) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/u.test(entered))
    return readCivilDate('dateFieldType', entered) ? entered : undefined;
  if (!/(?:Z|[+-]\d{2}:\d{2})$/u.test(entered)) return undefined;
  const instant = new Date(entered);
  if (!Number.isFinite(instant.getTime())) return undefined;
  return (await calendarAt(instant))?.get(0)?.day;
}

/** Date fields and midnight-UTC business values use UTC calendar components. */
export function readCivilDate(
  kind: string | undefined,
  value: string,
): Date | null {
  if (kind === 'dateFieldType') {
    if (
      !/^\d{4}-\d{2}-\d{2}(?:T00:00(?::00(?:\.0+)?)?(?:Z|[+-]00:00)?)?$/u.test(
        value,
      )
    )
      return null;
    const day = value.slice(0, 10);
    const date = new Date(day + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === day
      ? date
      : null;
  }
  if (kind === 'dateTimeFieldType') {
    const date = new Date(value);
    if (date.getTime() % 86_400_000 === 0) return date;
  }
  return null;
}
