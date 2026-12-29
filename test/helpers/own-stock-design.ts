/**
 * BUILT-IN-OUT-1: the design of `own-stock-world`, for tests without a database:
 * a company's own orders, arrivals (goods come in at a cost) and jobs.
 */
import assert from 'node:assert/strict';

import { booksChain } from './monthly-books-designs.js';
import { withoutOrderingFor, type Json } from './part-for-record-designs.js';

/** That company's design with `more` of its own changes. */
export function ownStockDesign(more: readonly Json[] = []): Json {
  const applied = booksChain(more, withoutOrderingFor());
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Json;
}
