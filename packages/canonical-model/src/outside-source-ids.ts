/** BANK-LINK-1: the sources of rows from outside, apart, so the step catalogue names
 * them without a cycle. */
export const OUTSIDE_PROVIDER = 'northstar.outside';
export const OUTSIDE_FEEDS_SOURCE = `${OUTSIDE_PROVIDER}:source.connections`;
/** It is also what a connection fills whose rows no engine takes (0414). */
export const OUTSIDE_ROWS_SOURCE = `${OUTSIDE_PROVIDER}:source.rows`;
