/**
 * TOTALS-LINE-1: a total of a record opens exactly the records it counted.
 * What stands behind a total is read from the total's own declaration, so it
 * holds for every record type and every total a company makes. The records
 * themselves are read by the reader of the reports' figures.
 */
import {
  derivedOperandIds,
  type CompiledRollup,
} from '../../canonical-model/src/line-totals.js';
import type { RegisteredQueryDefinition } from './semantic-query-gateway.js';

export interface OpenTotalAsk {
  readonly fieldId: string;
  /** Records before this page, and how many it shows. */
  readonly offset: number;
  readonly count: number;
}

export type OpenedTotal =
  | {
      readonly kind: 'records';
      readonly entityId: string;
      /** The reader sees only their own of these: list and figure are theirs. */
      readonly ownOnly: boolean;
      /** What each record adds; absent where the total only counts. */
      readonly adds?: true;
      readonly records: readonly {
        readonly recordId: string;
        readonly value: string | null;
      }[];
      readonly recordCount: number;
      readonly readInstant: string;
    }
  /** It is worked out from totals that have no one list between them. `own`:
   * those of them worked out over the reader's own records alone. */
  | { readonly kind: 'several'; readonly own: readonly string[] }
  /** A right is missing: no figure, no name and no count. */
  | { readonly kind: 'withheld' }
  /** More than can be listed, or several companies at once. */
  | { readonly kind: 'narrow'; readonly ownOnly: boolean }
  /** The index the records are found by is not ready. */
  | { readonly kind: 'unready'; readonly ownOnly: boolean };

type Totals = Pick<RegisteredQueryDefinition, 'rollups' | 'derivedTotals'>;

/** The totals a figure is worked out from: itself, or a formula's, each once. */
export function totalsBehind(
  { rollups = [], derivedTotals = [] }: Totals,
  fieldId: string,
): readonly CompiledRollup[] {
  const read = new Set([fieldId]);
  // In evaluation order each reads only earlier ones, so from the last back.
  for (const total of derivedTotals.toReversed())
    if (read.has(total.fieldId))
      for (const id of derivedOperandIds(total.expression)) read.add(id);
  return rollups.filter((total) => read.has(total.fieldId));
}

/** Clocked time, booked time and what a button made count no records of a
 * list, so there is none to open. */
export const opensRecords = (total: CompiledRollup): boolean =>
  total.source === undefined || total.source === 'link';

/** Whether pressing this figure leads anywhere. */
export const totalOpens = (get: Totals, fieldId: string): boolean =>
  totalsBehind(get, fieldId).some(opensRecords);
