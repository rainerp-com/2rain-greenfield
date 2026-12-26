// postgres-suite: postgres-606 (estimate 260 s)
/**
 * STOCK-SPEED-1: the repaired stock functions answer as the old ones did, over
 * the documents of a company that keeps no stock in its books
 * (test/helpers/stock-speed-documents.ts).
 */
import test from 'node:test';

import { pairedDocuments } from '../helpers/stock-speed-documents.js';

test(
  'stock documents answer as before the repair, without stock books',
  { timeout: 900_000 },
  () => pairedDocuments('stock-speed-plain', false),
);
