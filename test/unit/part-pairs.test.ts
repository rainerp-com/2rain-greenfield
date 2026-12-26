/**
 * PAIRS-1: which parts of Customize refuse to work together. The list of parts
 * is complete, every pair has its answer in both orders, and each sentence an
 * owner is refused with is still the one that is said. The pairs that work are
 * tried in `part-pairs-1..10`; docs/execution/packets/PAIRS-1-list.md explains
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
    setSays([
      'stage.plain',
      'count.delivered',
      'view.metric',
      'raise.once',
      'books.bill',
      'raise.bill',
    ]),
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

/**
 * PAIRS-FIX-1: a refusal is a sentence somebody without the code can act on.
 * It says what to do, and holds no rule code, ID or word of the engines.
 */
test('every refusal of the list is in plain words and says what to do', () => {
  const engine =
    /northstar\.|undefined|NOT OFFERED|BILLING_|\b[a-z]+\.[a-zA-Z]+\b|capability|posting seat|transition|\bguard\b|\bbind\b|binding|predicate|operand|component|lifecycle block|unique ID|declares?\b/iu;
  const act =
    /\b(?:take|choose|leave|let|set|put|use|give|add|remove|keep|bill|credit|total|first|change|name|say|say|call|retire|press)\b/iu;
  const words = (says: string) => says.replace(/^[A-Z][A-Z_]+: /u, '');
  assert.deepEqual(
    RATCHET.refused
      .map((one) => ({ ...one, says: words(one.says) }))
      .filter(({ says }) => engine.test(says) || !act.test(says))
      .map(({ first, second, says }) => `${first}, then ${second}: ${says}`),
    [],
  );
});

/** Refused in one order only, and the reason a person gives for it. */
const ONE_WAY: readonly (readonly [RegExp, string])[] = [
  [
    /a rule covers every action there is when it is made/u,
    'A rule that waits is made over the actions there are. A new one would walk around it, so it is refused; made first, it is covered.',
  ],
  [
    /and the customer signature “[^”]+”: take one|^CUSTOMIZE_SIGNATURE_CONFLICT: The signature “[^”]+” was ended/u,
    'A signature that was ended leaves the record free. One that stands does not.',
  ],
  [
    /^A list of steps hands over or takes back first/u,
    'A list of steps has one order, and the sentence says how to reach it.',
  ],
  [
    /^CUSTOMIZE_LINE_STOCK_INVALID: These lines already take stock/u,
    'The change must repeat what the lines do already; the form does.',
  ],
  [
    /Use the form “Sales tax” in Customize, which turns both on in one change\.$/u,
    'A credit form on a taxed invoice taxes its credits itself. Where the credits stand first, tax goes on both in one change, as the form does.',
  ],
];
test('what works in one order is refused in the other only for a named reason', () => {
  const refused = new Set(RATCHET.refused.map((r) => key(r.first, r.second)));
  const unnamed = RATCHET.refused.filter(
    ({ first, second, says }) =>
      typeof orderOf(partOf(second), partOf(first)) !== 'string' &&
      !refused.has(key(second, first)) &&
      !ONE_WAY.some(([reason]) => reason.test(says)),
  );
  assert.deepEqual(
    unnamed.map((r) => `${r.first}, then ${r.second}: ${r.says}`),
    [],
  );
});
