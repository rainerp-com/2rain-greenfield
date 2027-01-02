import { createHash } from 'node:crypto';
import { BOOKING_USAGE_BINDING } from './booking.js';
import { companyListOf } from './company-lists.js';
import type { EngineFigureDeclaration } from './engine-sources.js';
import { freeQuestions } from './booking-free-question.js';
import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import { registerEngineSourceProvider } from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';

/** KIND-COUNT-1 as others may list it: bookings by kind that can no longer be
 * served. */
export const SHORT_OF_KIND_SOURCE = 'northstar.booking:source.short_of_kind';
export const SHORT_OF_KIND_COLUMNS = toldColumns('northstar.booking', [
  ['record', 'Booked for'],
  ['said', 'In words'],
  ['kind', 'Kind'],
  ['from', 'From'],
  ['until', 'Until'],
  ['asked', 'Asked for'],
  ['missing', 'Missing'],
]);

/** An ordinary list may show the actual named resource of each unit role.
 * The stable id is of the binding's slot, not of a field name, trade or
 * resource's current assignment. It remains an on-page-only figure. */
export const bookingRoleFigureId = (slotId: string): string =>
  `northstar.booking:figure.role_${createHash('sha256').update(slotId).digest('hex')}`;
export const BOOKING_ROLE_FIGURE_PAGE = 30;
export interface BookingRoleFigureDetail {
  readonly slotId: string;
  readonly ownerQueryId: string;
  readonly resourceQueryId: string;
}

export function bookingRoleFigures(
  revision: unknown,
): readonly EngineFigureDeclaration[] {
  const queries = rows(revision, 'queries');
  const seen = new Set<string>();
  return rows(revision, 'operations').flatMap((operation) => {
    const booking = operation.booking as Json | undefined;
    if (
      !active(operation) ||
      booking?.bindingVersion !== 'booking.commitment/v1' ||
      booking.operation !== 'hold' ||
      booking.kind !== 'unit' ||
      typeof booking.slotId !== 'string' ||
      typeof booking.ownerEntity !== 'string' ||
      typeof booking.resourceEntity !== 'string' ||
      typeof booking.resourceReadPermission !== 'string' ||
      seen.has(booking.slotId)
    )
      return [];
    const list = companyListOf(revision, booking.ownerEntity);
    if (!list) return [];
    const owner = queries.filter(
      (query) =>
        active(query) &&
        query.queryType === 'get' &&
        target(query.sourceEntity) === booking.ownerEntity &&
        (query.readModel as Json | undefined)?.binding ===
          BOOKING_USAGE_BINDING,
    );
    const resource = queries.filter(
      (query) =>
        active(query) &&
        query.queryType === 'get' &&
        query.tier === 'q0' &&
        !query.readModel &&
        target(query.sourceEntity) === booking.resourceEntity &&
        target(query.permission) === booking.resourceReadPermission,
    );
    if (owner.length !== 1 || resource.length !== 1) return [];
    seen.add(booking.slotId);
    const label =
      typeof operation.label === 'string'
        ? operation.label
        : String((operation.label as Json | undefined)?.text ?? '');
    const detail: BookingRoleFigureDetail = {
      slotId: booking.slotId,
      ownerQueryId: String(owner[0]!.queryId),
      resourceQueryId: String(resource[0]!.queryId),
    };
    return [
      {
        figureId: bookingRoleFigureId(booking.slotId),
        ofTypeId: booking.ownerEntity,
        label: label.replace(/^Hold\s+/iu, '') || 'Booked resource',
        value: { kind: 'text' },
        about:
          'the actual resource named by this role, and whether held, booked or in use; where this person can read both records. Nothing is chosen or changed by showing it',
        rests: {
          queryIds: [list],
          readQueryIds: [detail.ownerQueryId, detail.resourceQueryId],
          fieldIds: [],
        },
        judged: true,
        known: 'shown',
        speaksOf: 'now',
        limits: {
          rows: BOOKING_ROLE_FIGURE_PAGE,
          page: BOOKING_ROLE_FIGURE_PAGE,
        },
        detail,
      } satisfies EngineFigureDeclaration,
    ];
  });
}

registerEngineSourceProvider({
  provider: 'northstar.booking',
  questions: freeQuestions,
  figures: bookingRoleFigures,
  sources: (revision) =>
    sourceOfOneRecord(revision, {
      sourceId: SHORT_OF_KIND_SOURCE,
      label: 'More is asked for than there is',
      row: 'One booking by kind of which something is missing.',
      stays:
        'It stays on this page: when a unit is lost or taken out of use after it was promised, nothing else tells it here.',
      columns: SHORT_OF_KIND_COLUMNS,
      typeIds: rows(revision, 'operations').flatMap((one) => {
        const booking = one.booking as Json | undefined;
        return active(one) && booking?.kind === 'class'
          ? [String(booking.resourceEntity), String(booking.ownerEntity)]
          : [];
      }),
    }),
});
