// postgres-suite: postgres-752 (estimate 200 s)
/**
 * LIST-SPEED-1: a list that works figures out stays fast, for a record type no
 * code names (kilns) and for the built-in items. Not a time is asked, which
 * hangs on the machine, but what PostgreSQL read to answer, by its own account
 * (EXPLAIN ANALYZE): a page finds the lines of its records by an index, and a
 * view that keeps rows by a figure reads the lines once for all of them. A
 * figure that loses its index reads the whole table for every row, and is red.
 * Beside it the figures themselves, added up apart from the list's statement.
 */
import test from 'node:test';

import { figureLists } from '../helpers/figure-lists-cases.js';

test(
  'LIST-SPEED-1: a list works its figures out by an index, on a type no code names',
  { timeout: 900_000 },
  (t) => figureLists(t, 'figure-lists'),
);
