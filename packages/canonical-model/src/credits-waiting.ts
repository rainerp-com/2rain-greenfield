/**
 * SUPPLIER-CREDIT-1: "Returned, credit expected" on the page of a return, of
 * the arrival it is of, of that arrival's order and of the supplier: each
 * returned line the supplier had billed and not credited yet. The database
 * answers only a person who may read all that the return itself reads (0251).
 */
export interface CreditsWaiting {
  readonly rows: readonly {
    readonly name: string;
    readonly quantity: string;
    readonly sentBack: string;
    readonly unit: string;
    readonly amount: string;
  }[];
  /** One total for each currency. */
  readonly totals: readonly string[];
}
