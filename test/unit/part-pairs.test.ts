/**
 * PAIRS-1: which parts of Customize refuse to work together. The list of parts
 * is complete, every pair has its answer in both orders, and each sentence an
 * owner is refused with is still the one that is said. The pairs that work are
 * tried in `part-pairs-1..6`; docs/execution/packets/PAIRS-1-list.md explains
 * the refusals.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { CUSTOMIZATION_PATCH_KINDS } from '../../packages/customization/src/index.js';
import { NO_PART, PARTS } from '../helpers/part-pairs-parts.js';
import { orderOf, partOf } from '../helpers/part-pairs-run.js';
import {
  answeredOrders,
  pairSays,
  RATCHET,
  setSays,
} from '../helpers/part-pairs-sets.js';

test('every change kind is a part, or says why it is none', () => {
  const named = new Set(PARTS.flatMap(({ kinds }) => kinds));
  assert.deepEqual(
    CUSTOMIZATION_PATCH_KINDS.filter(
      (kind) => !named.has(kind) && !(kind in NO_PART),
    ),
    [],
    'add a part to test/helpers/part-pairs-parts.ts',
  );
  assert.deepEqual(
    Object.keys(NO_PART).filter((kind) => named.has(kind)),
    [],
  );
  assert.equal(new Set(PARTS.map(({ id }) => id)).size, PARTS.length);
});

const key = (first: string, second: string) => `${first} > ${second}`;
test('every two parts have an answer, whichever comes first', () => {
  const answered = answeredOrders(RATCHET);
  const open = PARTS.flatMap((a) =>
    PARTS.filter((b) => b !== a && typeof orderOf(a, b) !== 'string')
      .map((b) => key(a.id, b.id))
      .filter((pair) => !answered.has(pair)),
  );
  assert.deepEqual(
    open,
    [],
    'a new part is tried with every other one: node --import tsx test/helpers/part-pairs-generate.ts',
  );
});

test('two parts that go together are found when they stop', () => {
  // The control takes the connection between these two away.
  assert.equal(
    setSays(['stage.plain', 'count.delivered', 'view.metric', 'raise.once']),
    null,
  );
});

test('no two parts crash', () => {
  assert.deepEqual(
    RATCHET.refused.filter(
      ({ where }) => !['form', 'saved', 'compiler'].includes(where),
    ),
    [],
  );
});

test('each refusal still says what the list says', async (t) => {
  // One pair for each part that is refused and each sentence.
  const seen = new Set<string>();
  for (const { first, second, at, where, says } of RATCHET.refused) {
    const same = `${partOf(at).id}|${says}`;
    const said = says.replaceAll(/custom_\w+|“[^”]+”/gu, '');
    if (seen.has(same) || seen.has(said)) continue;
    seen.add(same).add(said);
    await t.test(`${first}, then ${second}`, () => {
      assert.deepEqual(
        pairSays(first, second),
        { where, at, says },
        'they work now, or say something else: generate the list again',
      );
    });
  }
});
