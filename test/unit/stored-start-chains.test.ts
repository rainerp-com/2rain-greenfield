/**
 * WRITTEN-AT-APPLY-1, test (b), the long chains the tests hold: every change
 * of each gives the same design on the stored release as on the chain made
 * again. `stored-start-combined.test.ts` has the others.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  assertSameBothWays,
  recordedChanges,
} from '../helpers/stored-start.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
const { designs } = JSON.parse(
  readFileSync('test/fixtures/stored-reads/designs.json', 'utf8'),
) as { designs: Record<string, { chain?: readonly unknown[] }> };
const chains = Object.entries(designs).flatMap(([name, { chain }]) =>
  chain ? [[name, chain] as const] : [],
);
assert.ok(chains.length >= 2);

for (const [name, chain] of chains)
  test(`${name}: every change gives the same design from the stored release as from the replayed chain`, () => {
    assert.ok(chain.length > 1);
    assertSameBothWays(name, base, recordedChanges(chain));
  });
