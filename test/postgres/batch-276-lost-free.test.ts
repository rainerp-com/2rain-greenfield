// postgres-suite: postgres-744 (estimate 200 s)
/**
 * BATCH-276, LOST-UNIT-2: a loss the company does not charge. The action adds no
 * line, so "Bill losses" finds nothing, and what it issues is the invoice its
 * charges made. By hand: out ten days ago at 09:00 and lost three days ago is a
 * week, 400.00, a started day, 100.00, and the delivery, 25.00: 525.00. The undo
 * finds that invoice by the charges alone and voids it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { op } from '../helpers/booking-edges-world.js';
import { LOST_FREE_STEPS } from '../helpers/lost-beside-steps.js';
import { lostWorld } from '../helpers/lost-unit-world.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

const ORDER = TYPES.rental;
const FREE = op(`${ORDER}_action_lost_at_no_charge`);
const BACK = op(`${ORDER}_action_undo_lost_at_no_charge`);

test(
  'a loss that is not charged bills the rent alone, once, and its undo voids that invoice',
  { timeout: 900_000 },
  async (t) => {
    const w = await lostWorld('batch-276-lost-free', {
      bare: true,
      steps: LOST_FREE_STEPS,
    });
    t.after(() => w.admin.end());
    await w.receive(['9400']);
    const unit = await w.unit('F-1');
    const order = await w.out('Order 1', unit, 10);
    const entries = (await w.journal()).length;
    const lines = async () =>
      (await w.journal()).slice(entries).map((entry) => entry.lines);

    const key = randomUUID();
    const reviewed = await w.review(FREE, order, w.lostOn(w.day(-3)));
    assert.ok(reviewed.grant, w.said(reviewed));
    assert.equal(
      (await w.confirm(FREE, reviewed, key)).outcome,
      'succeeded',
      'the loss is not taken',
    );
    const [bill, ...more] = await w.bills();
    assert.deepEqual(more, []);
    assert.equal(bill!.state, 'open');
    // The week, the started day and the delivery; no line is of the unit.
    assert.deepEqual(
      bill!.lines.map(({ amount }) => Number(amount)),
      [400, 100, 25],
    );
    assert.deepEqual(await lines(), [['1100 D 52500', '4000 C 52500']]);

    // The same press sent again is answered as it was: nothing is billed twice.
    assert.equal((await w.confirm(FREE, reviewed, key)).outcome, 'succeeded');
    assert.deepEqual(
      (await w.bills()).map(({ id }) => id),
      [bill!.id],
    );
    assert.equal((await lines()).length, 1);

    const back = await w.review(BACK, order);
    assert.ok(back.grant, w.said(back));
    assert.equal((await w.confirm(BACK, back)).outcome, 'succeeded');
    assert.deepEqual(
      (await w.bills()).map(({ id, state }) => [id, state]),
      [[bill!.id, 'void']],
    );
    assert.deepEqual(await lines(), [
      ['1100 D 52500', '4000 C 52500'],
      ['1100 C 52500', '4000 D 52500'],
    ]);
    assert.equal(await w.state(TYPES.unit, unit), 'available');
    assert.equal((await w.booking(order)).state, 'inUse');
  },
);
