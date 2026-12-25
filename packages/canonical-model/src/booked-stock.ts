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
  /** What orders reserve here beside them; null when this person may not read it. */
  readonly reserved: string | null;
  /** What can still be taken; null whenever `reserved` is. */
  readonly free: string | null;
  readonly units: readonly { readonly name: string; readonly out: boolean }[];
  /** Units counted in `booked` and not named in `units`. */
  readonly moreUnits: number;
}
export type BookedStock =
  | {
      readonly status: 'ready';
      readonly rows: readonly BookedStockRow[];
      /** Places this page leaves out; an item's own page shows its own. */
      readonly morePlaces: number;
      /** Booked units without an item or a place: no figure counts them. */
      readonly uncounted: {
        readonly count: number;
        readonly names: readonly string[];
      };
    }
  /** A read that is not this person's, or one that could not be made. */
  | { readonly status: 'withheld' | 'failed' };

/** Exact: what a slip that takes stock no order reserved can still take. */
export const freeToTake = (
  onHand: bigint,
  booked: bigint,
  reserved: bigint,
): bigint => {
  const free = onHand - booked - reserved;
  return free > 0n ? free : 0n;
};
