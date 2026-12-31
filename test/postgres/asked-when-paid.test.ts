// postgres-suite: postgres-1082 (estimate 120 s)
/**
 * OUTSIDE-1-A1 on PostgreSQL: a bill has to be paid only for some records. What
 * the action leaves out, the hand-over and the review leave out too, and what it
 * asks they ask. A made-up company; no code names its types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { GOING_STEPS, paidRule } from '../helpers/going-out-design.js';
import { withGoingWorld } from '../helpers/going-out-world.js';
import { HELD, JOB } from '../helpers/money-asks-design.js';
import { entity, field } from '../helpers/proof-names.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const RULE = paidRule(JOB, 'Make ready', {
  through: 'Let go unpaid',
  held: [entity(HELD)],
});
/** Everybody but “Friend” pays before it goes out. */
const NOT_FRIENDS: Step = {
  name: 'Who has to pay before',
  draft: (authored) => ({
    ...(RULE.draft(authored) as object),
    askedWhen: {
      kind: 'comparison',
      schemaVersion: 'v6',
      operator: 'notEqual',
      left: {
        kind: 'field',
        schemaVersion: 'v6',
        fieldId: field(`${JOB}_name`),
        select: 'value',
      },
      right: {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: { kind: 'text', value: 'Friend' },
      },
    },
  }),
};

test('paid before it goes, only for some', { timeout: 900_000 }, (t) =>
  withGoingWorld(
    'asked-paid',
    async (w) => {
      const billed = async (name: string) => {
        const one = await w.priced(JOB, name, [[name, '180.00']]);
        const bill = await w.billAndIssue(JOB, one.id);
        return { ...one, bill };
      };
      await t.test('one that is left out goes, and goes out', async () => {
        const one = await billed('Friend');
        assert.equal(await w.stops(JOB, 'make_ready', one.id), null);
        assert.equal(await w.move(JOB, 'make_ready', one.id), 'done');
        const tent = await w.booked(JOB, one.id);
        assert.equal(await tent.stops(), null);
        assert.equal(await tent.out(), 'done');
        assert.equal(await tent.state(), 'inUse');
      });
      await t.test('any other is stopped at both', async () => {
        const one = await billed('Gate');
        const why = /Gate is not paid yet: CAD 180\.00 is missing/u;
        assert.match((await w.stops(JOB, 'make_ready', one.id)) ?? '', why);
        assert.match(await w.move(JOB, 'make_ready', one.id), why);
        const paid = await w.pay(one.bill, '180');
        assert.equal(await w.move(JOB, 'make_ready', one.id), 'done');
        const tent = await w.booked(JOB, one.id);
        await paid.back();
        assert.match(await tent.out(), why);
        assert.equal(await tent.state(), 'confirmed', 'it went out unpaid');
      });
    },
    [...GOING_STEPS, NOT_FRIENDS],
  ),
);
