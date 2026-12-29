/**
 * WRITTEN-AT-APPLY-1, test (b), the long chains the tests hold: every change
 * of each gives the same design on the stored release as on the chain made
 * again. `stored-start-combined.test.ts` has the others.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { KIND_STEPS } from '../helpers/kind-count-steps.js';
import {
  ent,
  hostChange,
  lineStockMember,
  NS,
} from '../helpers/line-stock-fixture.js';
import {
  assertSameBothWays,
  recordedChanges,
  takenBy,
} from '../helpers/stored-start.js';
import { tryStepsOn } from '../helpers/three-in-one-setup.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
const { designs } = JSON.parse(
  readFileSync('test/fixtures/stored-reads/designs.json', 'utf8'),
) as { designs: Record<string, { chain?: readonly unknown[] }> };
const chains = Object.entries(designs).flatMap(([name, { chain }]) =>
  chain ? [[name, chain] as const] : [],
);
/** Of 33 and 88 changes, those that touch no built-in order or bill. */
const TAKEN: Readonly<Record<string, number>> = {
  'three in one': 32,
  'combined rental, repair and distribution': 84,
};
assert.deepEqual(
  chains.map(([name]) => name).sort(),
  Object.keys(TAKEN).sort(),
);

for (const [name, chain] of chains)
  test(`${name}: every change gives the same design from the stored release as from the replayed chain`, () => {
    const taken = takenBy(base, recordedChanges(chain));
    assert.equal(taken.length, TAKEN[name]);
    assertSameBothWays(name, base, taken);
  });

// What a save settles after every change, a platform upgrade settles too.
test('a line that asks for a machine by kind: the same design from the stored release, the chain and a platform upgrade', () => {
  const { changes, failed } = tryStepsOn(base, KIND_STEPS('stop'));
  assert.deepEqual(failed, []);
  assertSameBothWays(
    'asked by kind',
    base,
    changes.map(({ patch }): CustomizationPatch => patch),
  );
});

test('a record type given by name only that gets lines and a stock link afterwards: their rights are by name only too, at a platform upgrade as well', () => {
  assertSameBothWays(
    'given by name only',
    base,
    recordedChanges([
      hostChange(),
      {
        kind: 'declarePermissionByName',
        permission: `${NS}:permission.custom_repair_order_read`,
        mark: 'byName',
      },
      {
        kind: 'addLineTable',
        entity: ent('repair_order'),
        label: 'Repair notes',
        fields: [{ label: 'Note', type: 'text', required: true }],
      },
      lineStockMember(),
    ]),
  );
});
