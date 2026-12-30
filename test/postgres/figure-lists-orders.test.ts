// postgres-suite: postgres-763 (estimate 120 s)
/**
 * LIST-SPEED-1 on the frozen design: the figures of the items beside the lines
 * of the retired orders, and those orders' own list. Only that design has these
 * tables and that list. What is claimed of them is claimed of a company's own
 * types, and of the stock itself, in `figure-lists.test.ts`.
 */
import '../helpers/use-orders-design.js';
import test from 'node:test';

import { figureLists } from '../helpers/figure-lists-cases.js';

test(
  'LIST-SPEED-1: the items beside the retired orders, and the list of those orders',
  { timeout: 900_000 },
  (t) => figureLists(t, 'figure-lists-orders', true),
);
