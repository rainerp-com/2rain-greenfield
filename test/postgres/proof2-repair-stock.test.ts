// postgres-suite: postgres-435 (estimate 300 s)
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
      'S26 a part added to an open job is held at once',
      days.asksForAPart,
    );
    await say('S27 held, taken, still owed', days.owedAndHeld);
    await say('S29 parts that are not from our shelf', days.notOurs);
    await say(
      'S33 work done by another shop: 120.00 from the order, 135.00 once billed, 120.00 again',
      days.anotherShop,
    );
    await say(
      'S33 billed at 110.00: the other 10.00 still counts as ordered, the line 12.00 less, and nothing moves by itself',
      days.cheaperShop,
    );
    await say(
      'a cost changes on a drafted and on an issued bill, up and down',
      days.changedCost,
    );
    await say(
      '0.34 plus 20 % is 0.41 on the line, on the bill and in the books',
      days.roundedOnce,
    );
    await say('S34 complete, close, reopen', days.finishing);
    await say('S34 a task is added while Complete is pressed', days.atOnce);
    await say(
      'S36 a job on an issued invoice is not cancelled, and is told its number',
      days.cancelBilled,
    );
    await say('S37 a Draft job is not billed', days.draftBill);
    await t.test('S41 the other company sees nothing of this', async () => {
      assert.deepEqual(await south(), before);
    });
  }),
);
