import { BOOKING_USAGE_CAPABILITY } from './booking.js';
import type { CalendarCount } from './civil-calendar.js';

/**
 * FACTS-OF-DATES-1: a total that reads the time of the record's own booking
 * (`addDerivedValue` `total` with `source: { kind: 'booking' }`): whole months
 * by the calendar, then whole weeks of what is left, then the days left, from
 * the first hand-over of one booking role until its charge ended: when it was
 * stopped, else collected, else back (RENT-STOPS-1, one answer for both).
 *
 * - The moments are those that stand now, so a corrected hand-over or return
 *   shows at the next read. Nothing is stored, and a bill keeps its own lines.
 * - Counted on the company's clock with the price block's calendar
 *   (`civil-calendar.ts`): a started day counts. Time before that end in which
 *   it did not work, or was stopped and went on, is not taken out.
 * - Empty, with the reason, while nothing went out, while it is out and its
 *   charge goes on (a stop still to come counts from its moment), and
 *   where the time has a gap: an exchange has none, a second hire has one.
 * - Read by `platform.booking_moments_for_records` under the permission of the
 *   record's own booking list, in the record's own company; without it the
 *   total is withheld, never smaller.
 */
export const BOOKED_TIME_SOURCE = 'booking' as const;
export const BOOKED_TIME_COUNTS = ['months', 'weeks', 'days'] as const;
export type BookedTimeCount = keyof CalendarCount;

/** Query catalog reader rung: an older reader refuses the source by name.
 * Provisional: renumbered at merge. */
export const BOOKED_TIME_QUERY_READER = 256;

/** Whole numbers of at most six digits: 9,999 years are 119,988 months. */
export const BOOKED_TIME_DIGITS = 6;

export const BOOKED_TIME_SENTENCES = {
  shape:
    'The time of a booking is counted in months, weeks or days, and names nothing but the booking role.',
  none: (type: string) =>
    `${type} has no such booking role whose hand-over and return are recorded.`,
  inRule: (total: string) =>
    `A rule cannot read “${total}”: a hand-over, a stop or a return does not lock the record. Show it on the page instead.`,
  nested: 'A total of totals cannot read the time of a booking yet.',
} as const;

const PART_WORDS: Readonly<Record<BookedTimeCount, string>> = {
  months: 'the whole months, by the calendar,',
  weeks: 'the whole weeks left after its whole months,',
  days: 'the days left after its whole months and weeks',
};
/** Said by the form, the approver's text and the assistant alike. */
export const bookedTimeWords = (count: BookedTimeCount, role: string): string =>
  `${PART_WORDS[count]} from the first hand-over of ${role} until its charge ended (when it was stopped, else collected, else back), on the company’s own clock; a started day counts as a day, and time before that in which it was stopped or did not work is not taken out. Empty while its charge goes on. It follows a corrected hand-over, stop, collection or return; what is already billed stays. “Hidden” to anyone who cannot see its bookings`;

type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const targetId = (value: unknown): string | undefined =>
  isRow(value) && typeof value.targetId === 'string'
    ? value.targetId
    : undefined;

/** The booking roles of a record type whose time can be counted, and the read
 * whose permission decides who sees it: from the release, never a request. */
export function bookedTimeRoles(
  pkg: {
    readonly operations: readonly unknown[];
    readonly queries: readonly unknown[];
  },
  entityId: string,
): readonly {
  readonly slotId: string;
  readonly queryId: string;
  readonly permissionId: string;
}[] {
  const usage = pkg.queries
    .filter(isRow)
    .find(
      (query) =>
        query.lifecycle !== 'retired' &&
        query.queryType === 'get' &&
        targetId(query.sourceEntity) === entityId &&
        isRow(query.readModel) &&
        targetId(query.readModel.capability) === BOOKING_USAGE_CAPABILITY,
    );
  const permissionId = usage && targetId(usage.permission);
  if (!usage || !permissionId) return [];
  const slots = new Set<string>();
  for (const operation of pkg.operations) {
    if (!isRow(operation) || operation.lifecycle === 'retired') continue;
    const { booking } = operation;
    if (
      isRow(booking) &&
      booking.ownerEntity === entityId &&
      booking.fulfilmentMode === 'tracked' &&
      booking.operation === 'start' &&
      typeof booking.slotId === 'string'
    )
      slots.add(booking.slotId);
  }
  return [...slots].sort().map((slotId) => ({
    slotId,
    queryId: String(usage.queryId),
    permissionId,
  }));
}
