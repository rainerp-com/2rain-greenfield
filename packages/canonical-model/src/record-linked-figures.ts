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
}
export interface CurrencyAmount {
  readonly currency: string;
  readonly amount: string;
}
