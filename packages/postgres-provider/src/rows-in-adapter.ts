/**
 * BANK-LINK-1: the written contract of a service that brings rows for a source
 * (movements of an account, readings of a meter). One file of ours for each
 * service, which knows its addresses and its words; everything else is general.
 * No adapter ships yet.
 *
 * WHAT A SERVICE HAS TO GIVE
 * - `account` and `currency`: which account the answer is of. Another one than was
 *   asked: nothing of the answer is kept.
 * - `rows`: every settled and pending row from `fromDay` on that is new or changed
 *   since the bookmark, and ALL rows of the days it calls `whole`.
 *   - `number`: the service's own, lasting: it never changes and is never used for
 *     another row. A service whose numbers change between pending and settled names
 *     the old one in `gone`. One without lasting numbers does not fit.
 *   - `bankNumber`: the number the bank itself gives, as its files show it, or none.
 *   - `amount`: decimal text in the currency. Plus is money in. On an account that
 *     owes a purchase is minus, and 500.00 owed is a balance of -500.00.
 *   - or `quantity` with its `unit`, for a source that is no money.
 * - `gone`: numbers the service took back. Absence alone is never taken as that.
 * - `whole`: the first and last day it shows in full, on the last page.
 * - `balance`: of all settled rows at this moment, on the last page, or none.
 * - `bookmark`: a value for its next question, up to 2,000 signs. An address in an
 *   answer is never followed: the adapter takes the value out of it.
 * - `more`: another page follows. At most 500 rows a page.
 *
 * AND WHAT THE KEY HAS TO BE: one that can only read. The adapter's review checks it.
 */
import type {
  ConnectorResponse,
  ConnectorTransportDefinition,
} from './connector-transport.js';

export interface RowsInQuestion {
  readonly account: string;
  readonly currency: string | null;
  /** `YYYY-MM-DD`, as every day here. */
  readonly fromDay: string;
  readonly today: string;
  readonly bookmark: string | null;
}
export interface RowsInRow {
  readonly number: string;
  readonly bankNumber?: string;
  readonly day: string;
  readonly amount?: string;
  readonly quantity?: string;
  readonly unit?: string;
  readonly words: string;
  readonly state: 'pending' | 'settled';
}
export type RowsInAnswer =
  | {
      readonly kind: 'rows';
      readonly account: string;
      readonly currency: string | null;
      readonly rows: readonly RowsInRow[];
      readonly gone?: readonly string[];
      readonly whole?: { readonly first: string; readonly last: string };
      readonly balance?: string;
      readonly bookmark?: string;
      readonly more: boolean;
    }
  /** The key is not taken, or the leave to read ran out. */
  | { readonly kind: 'keyRefused' | 'lapsed' | 'notReached' }
  | { readonly kind: 'busy'; readonly seconds?: number };

/** One reading call of the definition; the key is put on by the transport. */
export type RowsInCall = (
  operationId: string,
  query?: Readonly<Record<string, string>>,
) => Promise<ConnectorResponse>;

export interface RowsInAdapter {
  /** Its `connectorId` is the service's own, as `outside_services` has it. */
  readonly definition: ConnectorTransportDefinition;
  /** Asks for one page. What it throws is "against the contract". */
  ask(question: RowsInQuestion, call: RowsInCall): Promise<RowsInAnswer>;
}

/** It can only read: every call of the definition is a GET. */
export function readsOnly({ definition }: RowsInAdapter): boolean {
  return Object.values(definition.operations).every(
    ({ method }) => method === 'GET',
  );
}
