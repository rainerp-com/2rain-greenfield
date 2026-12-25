// postgres-suite: postgres-365 (estimate 300 s)
/**
 * PROOF-2, SCENARIOS-REPAIR.md S14, S26, S27, S29, S33, S34, S36, S37 and S41:
 * parts an open job holds, other costs on the same invoice, finishing and
 * cancelling, on PostgreSQL. Every expected figure is the scenario's own.
 * "TODAY WRONG" says what the program does now and what is expected; it turns
 * red when the cure is in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { workshop, type Workshop } from '../helpers/proof2-repair-shop.js';
import * as days from '../helpers/proof2-repair-stock-days.js';
import { STOCK_JOB_STEPS } from '../helpers/proof2-repair-stock-steps.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';

test('repair jobs, stock and finishing', { timeout: 1_500_000 }, (t) =>
  withRepairWorld('proof2-repair-stock', STOCK_JOB_STEPS, async (world) => {
    const w = await workshop(world);
    const other = await world.secondCompany('Southfield', 'SOUTH');
    const south = await days.southfield(
      await workshop(world.over(other), w.ana),
    );
    const before = await south();
    assert.equal(before.books['1100'], '100.00');
    const say = (name: string, run: (shop: Workshop) => Promise<void>) =>
      t.test(name, () => run(w));
    await say('S14 other costs on the same invoice', days.fiveOnOne);
    await say(
      'TODAY WRONG S26: a part added to an open job is not held, expected 2 held, got 0',
      days.asksForAPart,
    );
    await say('S27 held, taken, still owed', days.owedAndHeld);
    await say('S29 parts that are not from our shelf', days.notOurs);
    let expected: string | undefined;
    await t.test(
      'S33 work done by another shop, 135.00 once it has billed; the difference of 18.00 typed by hand',
      async () => {
        expected = await days.anotherShop(w);
      },
    );
    await t.test(
      'TODAY WRONG S33: before the other shop has billed the job costs 0.00, expected 120.00',
      () => {
        assert.equal(expected, '0.00');
      },
    );
    await t.test(
      'TODAY WRONG S33: billed at 110.00 instead of 120.00, no note says 12.00 less, expected one; nothing is credited by itself',
      async () => {
        assert.doesNotMatch(await days.cheaperShop(w), /\b12\.00/u);
      },
    );
    await say('S34 complete, close, reopen', days.finishing);
    await say('S34 a task is added while Complete is pressed', days.atOnce);
    await say(
      'TODAY WRONG S36: a job on an issued invoice is cancelled, expected refused by the invoice’s number',
      days.cancelBilled,
    );
    await say('S37 a Draft job is not billed', days.draftBill);
    await t.test('S41 the other company sees nothing of this', async () => {
      assert.deepEqual(await south(), before);
    });
  }),
);
