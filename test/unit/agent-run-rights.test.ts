// AI-BASE-1: the AI may do everything until a person sets a limit.
import assert from 'node:assert/strict';
import test from 'node:test';

import { CONFIRMATION_CLASSES } from '../../packages/operations-agent/src/risk.js';
import {
  aiMay,
  NO_LIMITS,
  type AiDeed,
  type AiLimit,
} from '../../packages/operations-agent/src/run-rights.js';

const deed = (over: Partial<AiDeed> = {}): AiDeed => ({
  kinds: ['moneyMoving'],
  recordTypeIds: ['x:thing'],
  somebodyThere: false,
  amount: null,
  ...over,
});
const limit = (over: Partial<AiLimit> = {}): AiLimit => ({
  limitId: 'l1',
  kinds: ['moneyMoving'],
  recordTypeIds: 'all',
  how: 'ask',
  when: 'always',
  above: null,
  ...over,
});
const may = (limits: readonly AiLimit[], over?: Partial<AiDeed>) =>
  aiMay(limits, deed(over)).may;
const money = (amount: bigint, currency = 'CAD') => ({
  amount: { amount, currency },
});

test('without limits every kind of deed is done at once, also with nobody there', () => {
  for (const kind of CONFIRMATION_CLASSES)
    for (const somebodyThere of [true, false])
      assert.deepEqual(
        aiMay(NO_LIMITS, deed({ kinds: [kind], somebodyThere })),
        { may: 'do' },
      );
});

test('a limit holds for its kinds and record types only', () => {
  assert.equal(may([limit()]), 'ask');
  assert.equal(may([limit()], { kinds: ['createUpdate'] }), 'do');
  // A plan that touches the kind among others is that kind too.
  assert.equal(
    may([limit()], { kinds: ['createUpdate', 'moneyMoving'] }),
    'ask',
  );
  assert.equal(may([limit({ kinds: 'all' })], { kinds: ['read'] }), 'ask');
  const other = limit({ recordTypeIds: ['x:other'] });
  assert.equal(may([other]), 'do');
  assert.equal(may([other], { recordTypeIds: ['x:thing', 'x:other'] }), 'ask');
  assert.equal(may([other], { recordTypeIds: [] }), 'ask');
});

test('a limit for when nobody is there', () => {
  const alone = limit({ when: 'nobodyThere' });
  assert.equal(may([alone]), 'ask');
  assert.equal(may([alone], { somebodyThere: true }), 'do');
});

test('a limit above an amount; what cannot be compared counts as above', () => {
  const above = [limit({ above: { currency: 'CAD', amount: 500_00n } })];
  assert.equal(may(above, money(500_00n)), 'do');
  assert.equal(may(above, money(500_01n)), 'ask');
  assert.equal(may(above, money(-500_01n)), 'ask');
  assert.equal(may(above, money(1n, 'USD')), 'ask');
  assert.equal(may(above, { amount: null }), 'ask');
});

test('never is stronger than ask, and the limits that decided are named', () => {
  assert.deepEqual(
    aiMay(
      [
        limit(),
        limit({ limitId: 'l2', how: 'never' }),
        limit({ limitId: 'l3', how: 'never', kinds: ['read'] }),
      ],
      deed(),
    ),
    { may: 'never', limitIds: ['l2'] },
  );
  assert.deepEqual(aiMay([limit(), limit({ limitId: 'l2' })], deed()), {
    may: 'ask',
    limitIds: ['l1', 'l2'],
  });
});
