/**
 * Live releases keep opening, on the FROZEN design of before the built-in
 * orders went, whose records the posting code still recognises. The same tests
 * on the application as it ships: `stored-release-reads-shipped.test.ts`.
 */
import '../helpers/use-orders-design.js';
import test from 'node:test';
import { STORED_RELEASE_CASES } from '../helpers/stored-release-cases.js';

for (const [name, run] of STORED_RELEASE_CASES) test(name, run);
