import {
  DateTimeBindingSchema,
  SavedDateTimeSchema,
  formatRecordZone,
  offsetLabel,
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

/** ADR-0087: record-zone text is the entire captured civil, offset and IANA
 * name, never recomputed against the current calendar or tzdb. */
export function recordZoneText(value: unknown): string | null {
  const saved = SavedDateTimeSchema.safeParse(value);
  return saved.success ? formatRecordZone(saved.data) : null;
}

/** Compact record-zone words for a dense list. Civil date, time precision,
 * captured IANA name and captured offset are still all visible. This is not
 * a viewer-zone conversion and is not used for exports. */
export function compactRecordZoneText(value: unknown): string | null {
  const saved = SavedDateTimeSchema.safeParse(value);
  if (!saved.success) return null;
  const { civil, offsetSeconds, zone } = saved.data;
  const time = civil
    .slice(11)
    .replace(/:00\.000$/u, '')
    .replace(/\.000$/u, '');
  const seconds = Math.abs(offsetSeconds) % 60;
  const offset =
    offsetLabel(offsetSeconds) +
    (seconds ? ':' + String(seconds).padStart(2, '0') : '');
  return `${civil.slice(0, 10)} ${time} ${offset} ${zone}`;
}

/** Compact only a field the caller knows is date-only. Keep its full year
 * for a screen reader and copies; a timed value never uses this function. */
export function quietDateOnly(html: string, now: Date = new Date()): string {
  const match = /^([A-Z][a-z]{2} \d{1,2})(, \d{4})$/u.exec(html);
  if (!match) return html;
  const [, day, year] = match;
  return `${day!}${year === `, ${String(now.getUTCFullYear())}` ? `<span class="sr-only">${year}</span>` : year!}`;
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
