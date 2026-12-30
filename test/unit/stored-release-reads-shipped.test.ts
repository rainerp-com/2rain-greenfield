/**
 * Live releases keep opening, on the application as it SHIPS: what a company
 * of today has published. The same tests on the frozen design:
 * `stored-release-reads.test.ts`.
 */
import test from 'node:test';
import { STORED_RELEASE_CASES } from '../helpers/stored-release-cases.js';

for (const [name, run] of STORED_RELEASE_CASES) test(name, run);
