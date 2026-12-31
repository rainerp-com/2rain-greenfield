/**
 * HIRE-RIGHT-1: a role that takes its hours from two dates of the record
 * (`periodFrom`) books those hours. While such a booking is held, confirmed, in
 * use, or over and can still be handed over late, the two dates say what is
 * booked, so the state writer refuses another value: a record whose end was
 * typed past the next booking of its unit would promise what nobody checked.
 *
 * The writer takes the record's own row lock before it reads the bookings
 * (`givesABookingItsHours`), whether or not a rule asks for it. Every booking
 * command locks the same row first (`booking_lock_kit_endpoints`) and compares
 * the record's revision after it, so of two people at once one waits and then
 * meets what the other did. Setting a date to what is booked is allowed.
 */
import type { PoolClient } from 'pg';

import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

interface BookedDates {
  readonly slotId: string;
  readonly role: string;
  readonly start: string;
  readonly end: string;
  /** HIRE-CORRECT-1: the button that changes the booking and these two dates
   * together, where the owner chose it. */
  readonly change?: string | undefined;
}
/** One live booking of a record, as `booking_record_hours` (0292) reads it. */
export interface RecordHours {
  readonly slotId: string;
  /** `noShow`: over without a hand-over, which may still be typed in. */
  readonly state: 'hold' | 'confirmed' | 'inUse' | 'noShow';
  readonly start: string;
  readonly end: string;
}

type Json = Readonly<Record<string, unknown>>;
const rows = (value: unknown, key: string): readonly Json[] => {
  const found = (value as Json | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Json[]) : [];
};

const declared = new WeakMap<
  object,
  ReadonlyMap<string, readonly BookedDates[]>
>();
/** By record type, the dates its roles take their hours from. */
function bookedDates(
  view: Pick<RequestRuntimeView, 'projections'>,
): ReadonlyMap<string, readonly BookedDates[]> {
  const surfaces = view.projections.surface.payload as object;
  const known = declared.get(surfaces);
  if (known) return known;
  const operations = new Map(
    rows(view.projections.operation.payload, 'operations').map((op) => [
      String(op.operationId),
      op,
    ]),
  );
  /** The booking operation an action presses first. */
  const pressed = (action: Json) => {
    const [step] = rows(action, 'steps');
    const op = operations.get(
      String((step?.operation as Json | undefined)?.targetId),
    );
    return op?.lifecycle === 'active' ? op : undefined;
  };
  const changes = new Map(
    rows(surfaces, 'surfaces')
      .flatMap((surface) => rows(surface.composition, 'actions'))
      .flatMap((action) => {
        const booking = pressed(action)?.booking as Json | undefined;
        return booking?.operation === 'changeInterval' &&
          rows(action, 'inputs').some(
            (i) => (i.periodOf as Json | undefined)?.record,
          )
          ? [[String(booking.slotId), String(action.label)] as const]
          : [];
      }),
  );
  // ROUTES-3B: or the one that changes the times of all in its set.
  for (const op of operations.values()) {
    const set = op.booking as Json | undefined;
    if (
      op.lifecycle === 'active' &&
      set?.bindingVersion === 'booking.exactSet/v1' &&
      set.operation === 'changeInterval'
    )
      for (const slotId of set.slots as readonly string[])
        if (!changes.has(slotId)) changes.set(slotId, String(op.label));
  }
  const found = new Map<string, BookedDates[]>();
  for (const surface of rows(surfaces, 'surfaces'))
    for (const action of rows(surface.composition, 'actions')) {
      const period = rows(action, 'inputs').find((i) => i.periodFrom)
        ?.periodFrom as { start: string; end: string } | undefined;
      const op = pressed(action);
      const booking = op?.booking as Json | undefined;
      if (
        !period ||
        !op ||
        booking?.operation !== 'hold' ||
        typeof booking.ownerEntity !== 'string'
      )
        continue;
      const of = found.get(booking.ownerEntity) ?? [];
      if (!of.some((one) => one.slotId === booking.slotId))
        of.push({
          slotId: String(booking.slotId),
          role: String(op.label ?? '').replace(/^Hold\s+/u, ''),
          start: period.start,
          end: period.end,
          change: changes.get(String(booking.slotId)),
        });
      found.set(booking.ownerEntity, of);
    }
  declared.set(surfaces, found);
  return found;
}

/** Does this patch write a date that a role of the record takes its hours from? */
export const givesABookingItsHours = (
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  patch: Readonly<Record<string, unknown>>,
): boolean =>
  (bookedDates(view).get(entityId) ?? []).some(
    ({ start, end }) =>
      Object.hasOwn(patch, start) || Object.hasOwn(patch, end),
  );

/** The live bookings of one record: of these roles, or of all of them. */
export async function recordHours(
  client: PoolClient,
  entityId: string,
  recordId: string,
  slots: readonly string[] | null,
): Promise<readonly RecordHours[]> {
  const { rows: read } = await client.query<{ hours: RecordHours[] }>(
    'SELECT north_star_internal.booking_record_hours($1,$2,$3) AS hours',
    [entityId, recordId, slots],
  );
  return read[0]!.hours;
}

const minute = (value: unknown): number | null => {
  const at =
    value && typeof value === 'object' && 'instant' in value
      ? (value as { instant: unknown }).instant
      : value;
  const ms = typeof at === 'string' ? Date.parse(at) : Number.NaN;
  return Number.isNaN(ms) ? null : Math.floor(ms / 60_000);
};

/** Why this change of a record's own dates is refused, or null. */
export async function bookedDateRefusal(
  client: PoolClient,
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
  recordId: string,
  prior: Readonly<Record<string, unknown>>,
  patch: Readonly<Record<string, unknown>>,
  labelOf: (fieldId: string) => string,
): Promise<{ readonly fieldId: string; readonly sentence: string } | null> {
  const changed = (fieldId: string) =>
    Object.hasOwn(patch, fieldId) &&
    minute(patch[fieldId]) !== minute(prior[fieldId]);
  const roles = (bookedDates(view).get(entityId) ?? []).filter(
    ({ start, end }) => changed(start) || changed(end),
  );
  if (!roles.length) return null;
  const booked = await recordHours(
    client,
    entityId,
    recordId,
    roles.map(({ slotId }) => slotId),
  );
  for (const role of roles)
    for (const hours of booked.filter((b) => b.slotId === role.slotId))
      for (const side of ['start', 'end'] as const) {
        const fieldId = role[side];
        if (!changed(fieldId) || minute(patch[fieldId]) === minute(hours[side]))
          continue;
        const name = role.role || 'booking';
        return {
          fieldId,
          sentence: `“${labelOf(fieldId)}” is also the ${side} of this record's booking (${name}), so it does not change by itself. Nothing was saved. ${
            hours.state === 'inUse'
              ? `${name} is handed over already, so what counts now is when it really comes back: record that with Return.${role.change && side === 'end' ? ` To agree another end, press “${role.change}”: it changes the booking and this date together.` : ''}`
              : hours.state === 'noShow'
                ? `That booking is over and nothing was handed over: if ${name} did go out, record that with Hand over first; if not, hold ${name} for the new hours first and then put the dates here to them.`
                : role.change
                  ? `To book other hours, press “${role.change}”: it changes the booking and this date together.`
                  : `To book other hours, cancel the booking, change the dates here and hold ${name} again.`
          }`,
        };
      }
  return null;
}
