import { fulfillmentDecimal, fulfillmentQuantity } from './fulfillment.js';
import type { ReservationLineRead } from './reservation-line-read.js';

/**
 * BUILDER-RESERVE-CAPACITY-1: how much of a released order line could be
 * reserved at its place, calculated from quantities the caller supplies.
 * It reads nothing, writes nothing and holds nothing.
 *
 * The arithmetic is the fulfillment engine's own, unchanged:
 *
 * - Exact decimals through `fulfillmentQuantity` / `fulfillmentDecimal`
 *   (18 fractional digits, |x| < 10^38), never floating point.
 * - Free at the place = posted on hand less what live reservations still hold
 *   of the item there (`fulfillment-lifecycle.ts` reserve: `onHand -
 *   identityReserved`; `fulfillment-read-model.ts`: `available`). Nothing is
 *   free at a place whose stock is not usable.
 * - Open on the line = ordered less shipped (net, as the kernel keeps it) less
 *   what the line's own live reservations still cover (`ordered - shipped -
 *   lineReserved`); the read model's open-to-ship is `ordered - shipped`.
 * - The same consistency refusal as the read model: shipped below zero or
 *   above ordered, or a negative hold, needs reconciliation.
 * - A requested quantity is refused in the same order and on the same
 *   comparisons as the reserve transition: shortage at the place first, then
 *   beyond the line's open quantity.
 *
 * Every figure must be supplied, stated for the same release, company, order
 * and line revisions, item, place and exact unit as the read line. An absent
 * figure is never taken as zero.
 *
 * Limit: the result is only as true as the supplied figures. No adapter reads
 * them from a live database for an owner-built line yet, so this is never a
 * claim of live availability; the reserve transition remains the only
 * authority, under its own locks.
 */
export interface ReservationPlaceFigures {
  readonly releaseId: string;
  readonly legalEntityId: string;
  readonly itemId: string;
  readonly locationId: string;
  /** The unit the figures are stated in; must equal the line's exactly. */
  readonly unit: string;
  /** Whether the place's stock is usable. */
  readonly usable: boolean;
  /** Posted on hand of the item at the place. */
  readonly onHand: string;
  /** What every live reservation still holds of the item at the place. */
  readonly held: string;
}

export interface ReservationLineFigures {
  readonly releaseId: string;
  readonly legalEntityId: string;
  readonly orderId: string;
  readonly orderRevision: number;
  readonly lineId: string;
  readonly lineRevision: number;
  readonly itemId: string;
  readonly unit: string;
  /** Confirmed shipped on the line, net of corrections. */
  readonly shipped: string;
  /** What the line's own live reservations still cover, at any place. */
  readonly held: string;
}

export interface ReservationCapacityInput {
  readonly line: ReservationLineRead;
  readonly place: ReservationPlaceFigures | undefined;
  readonly lineFigures: ReservationLineFigures | undefined;
  /** A proposed quantity to check, if any. */
  readonly requested?: string;
}

export interface ReservationCapacity {
  readonly releaseId: string;
  readonly orderId: string;
  readonly lineId: string;
  readonly itemId: string;
  readonly locationId: string;
  readonly unit: string;
  readonly onHand: string;
  readonly heldAtPlace: string;
  /** On hand less held at the place; zero where stock is not usable. */
  readonly free: string;
  readonly ordered: string;
  readonly shipped: string;
  readonly heldOnLine: string;
  /** Ordered less shipped less held on the line. */
  readonly open: string;
  /** The most that could be reserved now: min(free, open), never below 0. */
  readonly reservable: string;
  readonly requested: string | null;
  readonly basis: 'suppliedFigures';
}

export type ReservationCapacityReason =
  | 'missing'
  | 'identity'
  | 'stale'
  | 'unit'
  | 'quantity'
  | 'inconsistent'
  | 'shortage'
  | 'open';

export class ReservationCapacityError extends Error {
  override readonly name = 'ReservationCapacityError';
  readonly code = 'RESERVATION_CAPACITY_REFUSED' as const;
  constructor(
    readonly reason: ReservationCapacityReason,
    message: string,
    readonly figures: Readonly<Record<string, string>> = {},
  ) {
    super(message);
  }
}

const refuse = (
  reason: ReservationCapacityReason,
  message: string,
  figures?: Record<string, string>,
): never => {
  throw new ReservationCapacityError(reason, message, figures);
};

/** One supplied quantity, exactly as fulfillment parses it, or refuse. */
function exact(value: unknown, what: string): bigint {
  if (value === undefined || value === null)
    refuse('missing', `The ${what} is not known.`);
  if (typeof value !== 'string')
    refuse('quantity', `The ${what} is not an exact decimal.`);
  try {
    return fulfillmentQuantity(value as string);
  } catch {
    return refuse('quantity', `The ${what} is not an exact decimal.`);
  }
}

export function reservationCapacity(
  input: ReservationCapacityInput,
): ReservationCapacity {
  const { line, place, lineFigures } = input;
  if (!place) refuse('missing', 'The stock at the place is not known.');
  if (!lineFigures)
    refuse('missing', "The line's shipments and holds are not known.");

  // ---- the figures must be about this line, as it was read
  if (
    place!.releaseId !== line.releaseId ||
    lineFigures!.releaseId !== line.releaseId
  )
    refuse('stale', 'The figures belong to another release.');
  if (
    place!.legalEntityId !== line.legalEntityId ||
    lineFigures!.legalEntityId !== line.legalEntityId ||
    lineFigures!.orderId !== line.orderId ||
    lineFigures!.lineId !== line.lineId ||
    place!.itemId !== line.itemId ||
    lineFigures!.itemId !== line.itemId ||
    place!.locationId !== line.locationId
  )
    refuse('identity', 'The figures are for another line, item or place.');
  if (
    lineFigures!.orderRevision !== line.orderRevision ||
    lineFigures!.lineRevision !== line.lineRevision
  )
    refuse('stale', 'The order changed since the figures were read.');
  if (place!.unit !== line.unit || lineFigures!.unit !== line.unit)
    refuse('unit', `The figures are not stated in ${line.unit}.`);
  if (typeof place!.usable !== 'boolean')
    refuse('missing', 'Whether the place is usable is not known.');

  // ---- exact quantities; none is assumed
  const ordered = exact(line.quantity, 'ordered quantity');
  const onHand = exact(place!.onHand, 'stock on hand');
  const heldAtPlace = exact(place!.held, 'quantity held at the place');
  const shipped = exact(lineFigures!.shipped, 'shipped quantity');
  const heldOnLine = exact(lineFigures!.held, 'quantity held for the line');
  if (
    ordered <= 0n ||
    shipped < 0n ||
    shipped > ordered ||
    heldOnLine < 0n ||
    heldAtPlace < 0n
  )
    refuse('inconsistent', 'The fulfillment figures need reconciliation.');

  const free = place!.usable ? onHand - heldAtPlace : 0n;
  const open = ordered - shipped - heldOnLine;
  const smaller = free < open ? free : open;
  const reservable = smaller > 0n ? smaller : 0n;

  let requested: bigint | null = null;
  if (input.requested !== undefined) {
    requested = exact(input.requested, 'requested quantity');
    if (requested <= 0n)
      refuse('quantity', 'Reserve a quantity greater than zero.');
    if (free < requested!)
      refuse(
        'shortage',
        'The requested quantity is not fully available at this location',
        {
          available: fulfillmentDecimal(free),
          requested: fulfillmentDecimal(requested!),
        },
      );
    if (open < requested!)
      refuse(
        'open',
        'The requested quantity exceeds the order line open-to-ship quantity across locations',
        {
          openToReserve: fulfillmentDecimal(open),
          requested: fulfillmentDecimal(requested!),
        },
      );
  }

  return Object.freeze({
    releaseId: line.releaseId,
    orderId: line.orderId,
    lineId: line.lineId,
    itemId: line.itemId,
    locationId: line.locationId,
    unit: line.unit,
    onHand: fulfillmentDecimal(onHand),
    heldAtPlace: fulfillmentDecimal(heldAtPlace),
    free: fulfillmentDecimal(free),
    ordered: fulfillmentDecimal(ordered),
    shipped: fulfillmentDecimal(shipped),
    heldOnLine: fulfillmentDecimal(heldOnLine),
    open: fulfillmentDecimal(open),
    reservable: fulfillmentDecimal(reservable),
    requested: requested === null ? null : fulfillmentDecimal(requested),
    basis: 'suppliedFigures',
  });
}
