import {
  DateTimeBindingSchema,
  SavedDateTimeSchema,
  formatRecordZone,
  resolveTypedEntry,
  type DateTimeBinding,
} from '@north-star/canonical-model';

/**
 * ADR-0087 on the web: a logical dateTime field is entered as a civil date and
 * time in one-minute steps, with a zone for a per-record field, and shown in
 * record zone. The server resolves every entry; a refused entry comes back
 * with the typed values preserved and, in a repeated hour, both offsets to
 * choose from.
 */
type Payload = { readonly dateTimeBindings?: unknown };
type Bindings = ReadonlyMap<string, DateTimeBinding>;

/** A release's bindings are read once: every cell of a page asks for them. */
const readBindings = new WeakMap<object, Bindings>();
const NONE: Bindings = new Map();

export function dateTimeBindings(surfacePayload: unknown): Bindings {
  const bindings = (surfacePayload as Payload | null)?.dateTimeBindings;
  if (!Array.isArray(bindings)) return NONE;
  const known = readBindings.get(bindings);
  if (known) return known;
  const read = new Map(
    bindings.flatMap((binding: unknown) => {
      const parsed = DateTimeBindingSchema.safeParse(binding);
      return parsed.success
        ? [[parsed.data.fieldId, parsed.data] as const]
        : [];
    }),
  );
  readBindings.set(bindings, read);
  return read;
}

/**
 * APP-QUALITY-1: a captured value as a screen shows it, on one line: the day,
 * the time and the place whose clock it is ("Jan 1, 2027, 8:05 PM Edmonton").
 * The offset is said only in an hour that the clocks show twice. In a field
 * that always goes by the company's own clock the place stands in brackets,
 * and a cell leaves it to who listens (`quietDate`). Papers and exports keep
 * the whole capture. Null when the value is not one.
 */
export function recordZoneText(
  value: unknown,
  byCompanyClock = false,
): string | null {
  const saved = SavedDateTimeSchema.safeParse(value);
  if (!saved.success) return null;
  const { zone, civil } = saved.data;
  const whole = formatRecordZone(saved.data);
  const [, month, day, hour, rest, offset] =
    /^(\p{L}+) (\d+, \d+), (\d+):([\d:.]+) (\S+) /u.exec(whole) ?? [];
  if (!month) return whole;
  const again = resolveTypedEntry(civil.slice(0, 16), zone);
  const twice =
    again.status === 'refused' && again.code === 'DATE_TIME_AMBIGUOUS';
  const place = zone.split('/').at(-1)!.replaceAll('_', ' ');
  const at = Number(hour);
  return `${month.slice(0, 3)} ${day!}, ${String(at % 12 || 12)}:${rest!} ${at < 12 ? 'AM' : 'PM'}${twice ? ` ${offset!}` : ''} ${byCompanyClock ? `(${place})` : place}`;
}

/**
 * A day or a moment in a cell, short to look at: this year and the company's
 * own clock are left to a screen reader, and to who copies the text. Takes and
 * gives escaped text; anything that is not a date comes back as it went in.
 */
export function quietDate(html: string, now: Date = new Date()): string {
  const quiet = (words: string) => `<span class="sr-only">${words}</span>`;
  const match =
    /^([A-Z][a-z]{2} \d{1,2})(, \d{4})((?:, \d{1,2}:[\d:.]+ [AP]M(?: UTC\S+)?)?)( \([^()<>]+\))?$/u.exec(
      html,
    );
  if (!match) return html;
  const [, day, year, time, place] = match;
  return `${day!}${year === `, ${String(now.getUTCFullYear())}` ? quiet(year) : year!}${time!}${place ? quiet(place) : ''}`;
}

/** Display an instant in the requested zone, or in the server's local zone. */
export function displayInstant(value: string, timeZone?: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(date);
}

/**
 * The whole logical value a form submits, or `nothing` when the recorded
 * capture was re-sent unchanged (an untouched field keeps its capture).
 */
export function dateTimeFromForm(
  name: string,
  submission: Readonly<Record<string, string | undefined>>,
):
  | { readonly kind: 'nothing' }
  | { readonly kind: 'set'; readonly value: Record<string, string | number> } {
  const civil = submission[name] ?? '';
  const zone = submission[`${name}:zone`]?.trim() || undefined;
  const offset = submission[`${name}:offset`]?.trim();
  const recorded = submission[`${name}:recorded`]?.split('|');
  if (
    recorded &&
    recorded[0]?.slice(0, 16) === civil &&
    (zone === undefined || zone === recorded[1]) &&
    !offset
  )
    return { kind: 'nothing' };
  return {
    kind: 'set',
    value: {
      schemaVersion: 'northstar.date-time-value/v1',
      civil,
      ...(zone ? { zone } : {}),
      ...(offset ? { offsetSeconds: Number(offset) } : {}),
    },
  };
}
