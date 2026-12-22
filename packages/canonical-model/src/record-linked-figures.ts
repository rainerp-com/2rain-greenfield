/**
 * COST-MANY-1: what the records that link to a record were invoiced and cost.
 * Each cost stays on the one record it was posted to; this only shows it.
 * `null` is a figure this person may not read: it is never 0 instead.
 */
export interface LinkedTypeFigures {
  readonly entityId: string;
  /**
   * `withheld`: the person may not open these records, whether or not there
   * are any. `tooMany`: more link here than a page adds up.
   */
  readonly status: 'ready' | 'withheld' | 'tooMany';
  /** How many records link here; 0 unless `ready`. */
  readonly records: number;
  /** Issued, before tax, per currency. */
  readonly invoiced: readonly CurrencyAmount[] | null;
  /** Posted cost, per currency. */
  readonly cost: readonly CurrencyAmount[] | null;
  /** Stock taken for these records whose cost is not posted to them. */
  readonly partsNotIncluded: number;
  /** Put backs for these records that wait to post: the cost still has them. */
  readonly putBacksWaiting: number;
  /** The links by which a record of this type is counted. */
  readonly relationIds: readonly string[];
  /**
   * Bookings of this record by records of this type that do not link to it.
   * Absent where this type cannot book this record. Not `certain`: some could
   * not be read, or a past booking of a record whose link is empty does not
   * say what it booked. One of a record that names another is counted there.
   */
  readonly unlinkedBookings?: {
    readonly known: number;
    readonly certain: boolean;
  };
}
/** A type whose records belong here in some way and are not counted. */
export interface LeftOutType {
  readonly entityId: string;
  /**
   * `noCost`: links here and does not collect cost. `itself`: the record's own
   * type. `chain`: collects cost or is billed, reached only through another
   * record, by a link of its own or of its lines.
   * `booksOnly`: books this record and has no link to it.
   */
  readonly reason: 'noCost' | 'itself' | 'chain' | 'booksOnly';
}
export interface LinkedFigures {
  readonly types: readonly LinkedTypeFigures[];
  readonly leftOut: readonly LeftOutType[];
}
export interface CurrencyAmount {
  readonly currency: string;
  readonly amount: string;
}
