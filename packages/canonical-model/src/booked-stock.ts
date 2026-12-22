/**
 * BOOKED-STOCK-1: what a booking holds of an item's stock at one place, as the
 * stock pages show it. On hand is the posted stock, never changed by a booking.
 */
export interface BookedStockRow {
  readonly item: string;
  readonly place: string;
  readonly onHand: string;
  /** Units a booking holds here, each once however many bookings it has. */
  readonly booked: string;
  readonly free: string;
  readonly units: readonly { readonly name: string; readonly out: boolean }[];
}
export type BookedStock =
  | { readonly status: 'ready'; readonly rows: readonly BookedStockRow[] }
  /** A read that is not this person's, or more than one page reads whole. */
  | { readonly status: 'withheld' | 'tooMany' };

export interface HeldUnit {
  readonly entityId: string;
  readonly recordId: string;
  readonly name: string;
  readonly out: boolean;
  readonly itemId: string;
  readonly locationId: string;
}

/** Each unit once, whatever the reads repeat, summed at its item and place. */
export function heldAtPlaces(
  units: readonly HeldUnit[],
): ReadonlyMap<string, readonly HeldUnit[]> {
  const once = new Map(units.map((u) => [`${u.entityId}/${u.recordId}`, u]));
  return Map.groupBy(once.values(), (u) => `${u.itemId}/${u.locationId}`);
}
