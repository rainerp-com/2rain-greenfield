/** BANK-LINK-1: the sources of rows from outside, apart, so the step catalogue names
 * them without a cycle. */
export const OUTSIDE_PROVIDER = 'northstar.outside';
export const OUTSIDE_FEEDS_SOURCE = `${OUTSIDE_PROVIDER}:source.connections`;
/** It is also what a connection fills whose rows no engine takes (0433). */
export const OUTSIDE_ROWS_SOURCE = `${OUTSIDE_PROVIDER}:source.rows`;

/** The act by which a person answers a row that waits: each taker of rows (0433,
 * `outside_takers`) registers its own, and the general list offers what is here. */
export interface RowsTaker {
  readonly source: string;
  readonly answer: { readonly label: string; readonly does: string };
}
const TAKERS = new Map<string, RowsTaker>();
export function registerRowsTaker(taker: RowsTaker): void {
  if (TAKERS.has(taker.source))
    throw new Error(`Two takers of rows for ${taker.source}.`);
  TAKERS.set(taker.source, taker);
}
export const rowsTakers = (): readonly RowsTaker[] => [...TAKERS.values()];
