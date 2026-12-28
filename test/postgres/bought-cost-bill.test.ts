// postgres-suite: postgres-840 (estimate 150 s)
/**
 * LAST-RULES-1 on PostgreSQL, a company nobody has heard of: an errand was
 * guessed at 120.00 and is charged at 144.00, 20 % on top. What the outfitter
 * bills for the wish it is linked to is what it did cost, by itself: 135.00
 * makes 18.00 more on the client's next draft.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { expeditions } from '../helpers/bought-cost-days.js';
import {
  BILL,
  BY_ERRAND,
  ERRAND,
  FIXED,
  NOTE,
  REQUEST,
  tripSteps,
} from '../helpers/bought-cost-steps.js';
import { N } from '../helpers/proof-names.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';
import { withoutPermission } from '../helpers/without-permission.js';

test('what the supplier charged reaches the bill', { timeout: 900_000 }, (t) =>
  withRepairWorld('bought-cost-bill', tripSteps(BY_ERRAND), async (w) => {
    const x = await expeditions(w);
    /** A trip whose one errand was asked for as a wish of 120.00, billed. */
    const started = async (name: string, more: Record<string, string> = {}) => {
      await x.fresh();
      const trip = await x.trip(name);
      const { request, line: wish } = await x.wish(trip);
      const errand = await x.errand(trip, 'Ropes', more, {
        asked_for_as: wish,
      });
      return { trip, request, wish, errand };
    };

    await t.test('two bills for one line, in part, and a credit', async () => {
      const { trip, wish } = await started('Two bills');
      await x.home(trip);
      assert.deepEqual(await x.drafts(), [['144.00']], 'nothing is billed yet');
      await x.issue();
      assert.equal(await x.ready(trip), null);
      // 5 of 10 for 65.00, the other 5 at the price of the request: 125.00.
      await x.note([{ trip, wish, amount: '65', count: '5' }]);
      assert.equal(await x.ready(trip), 'CAD 6.00');
      assert.match(await x.charge(trip), /CAD 6\.00 more is billed/u);
      assert.deepEqual(await x.drafts(), [['6.00']]);
      // The other 5 for 70.00: 135.00 in all. The draft follows.
      const second = await x.note([{ trip, wish, amount: '70', count: '5' }]);
      assert.match(await x.charge(trip), /CAD 18\.00 more is billed/u);
      assert.deepEqual(await x.drafts(), [['18.00']]);
      const [draft] = (await x.bills()).filter((one) => one.state === 'draft');
      assert.match(draft!.text, /Ropes, difference/u);
      assert.doesNotMatch(draft!.text, /135|125|120/u);
      // Credited 5.00 of the second bill, before it is issued: 130.00.
      await x.credit([{ trip, noteLine: second.lines[0]!, amount: '5' }]);
      await assert.rejects(x.issue(), 'an old difference was issued');
      assert.match(await x.charge(trip), /CAD 12\.00 more is billed/u);
      assert.deepEqual(await x.issue(), ['12.00']);
      assert.match(await x.charge(trip), /Nothing new to bill/u);
      assert.equal(await x.ready(trip), null);
      // 2 pieces sent back, 28.00: 102.00. Said, and nothing issued changes.
      await x.credit([
        { trip, noteLine: second.lines[0]!, amount: '28', count: '2' },
      ]);
      assert.match(await x.charge(trip), /makes CAD 33\.60 less/u);
      assert.deepEqual((await x.bills()).map(({ amounts }) => amounts).sort(), [
        ['12.00'],
        ['144.00'],
      ]);
    });

    await t.test('a bill that is taken back is charged to nobody', async () => {
      const { trip, wish } = await started('Taken back');
      const note = await x.note([{ trip, wish, amount: '135', count: '10' }]);
      assert.match(await x.home(trip), /CAD 18\.00 more is billed/u);
      assert.deepEqual(await x.drafts(), [['144.00', '18.00']]);
      assert.equal(await x.voided(NOTE, note.id), 'done');
      await assert.rejects(x.issue(), 'a difference without its bill issued');
      await x.charge(trip);
      assert.deepEqual(await x.drafts(), [['144.00']]);
      assert.deepEqual(await x.issue(), ['144.00']);
      // It comes again, and is taken back after the client was billed.
      const again = await x.note([{ trip, wish, amount: '135', count: '10' }]);
      await x.charge(trip);
      assert.deepEqual(await x.issue(), ['18.00']);
      assert.equal(await x.voided(NOTE, again.id), 'done');
      assert.match(await x.charge(trip), /makes CAD 18\.00 less|Nothing new/u);
      assert.deepEqual((await x.bills()).map(({ amounts }) => amounts).sort(), [
        ['144.00'],
        ['18.00'],
      ]);
    });

    await t.test('a figure a person typed wins, and says so', async () => {
      const { trip, wish, errand } = await started('Typed', {
        turned_out: '130',
      });
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      const said = await x.home(trip);
      assert.match(said, /CAD 12\.00 more is billed/u);
      assert.match(
        said,
        /what a person typed as its cost counts here, not what the supplier billed/u,
      );
      assert.deepEqual(await x.drafts(), [['144.00', '12.00']]);
      await w.move('custom_expeditions', trip, 'go_again');
      await w.edit(ERRAND, errand, { turned_out: null });
      assert.match(await x.home(trip), /CAD 18\.00 more is billed/u);
      assert.deepEqual(await x.drafts(), [['144.00', '18.00']]);
    });

    await t.test('one total price does not grow by it', async () => {
      const { trip, wish } = await started('One price', { sort: FIXED });
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      await x.home(trip);
      assert.deepEqual(await x.issue(), ['144.00']);
      assert.match(await x.charge(trip), /Nothing new to bill/u);
      assert.equal(await x.ready(trip), null);
    });

    await t.test('an own price, or less than expected, is said', async () => {
      const own = await started('Own price', { charged: '162' });
      await x.note([
        { trip: own.trip, wish: own.wish, amount: '135', count: '10' },
      ]);
      assert.match(await x.home(own.trip), /Look at it by hand/u);
      assert.deepEqual(await x.drafts(), [['162.00']]);
      const less = await started('Less');
      await x.note([
        { trip: less.trip, wish: less.wish, amount: '110', count: '10' },
      ]);
      assert.match(await x.home(less.trip), /makes CAD 12\.00 less/u);
      assert.deepEqual(await x.drafts(), [['144.00']]);
    });

    await t.test('what ends on the request is not waited for', async () => {
      const { trip, wish, request } = await started('Ended');
      await x.note([{ trip, wish, amount: '65', count: '5' }]);
      await w.move(REQUEST, request, 'end');
      // 65.00 and nothing more to come: 78.00 instead of 144.00.
      assert.match(await x.home(trip), /makes CAD 66\.00 less/u);
      assert.deepEqual(await x.drafts(), [['144.00']]);
    });

    await t.test('what nobody can work out is left to a person', async () => {
      // One wish for two errands: its bill is not charged on twice.
      const { trip, wish } = await started('Shared');
      await x.errand(trip, 'Knots', {}, { asked_for_as: wish });
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      assert.match(await x.home(trip), /another line is linked to as well/u);
      assert.deepEqual(await x.drafts(), [['144.00', '144.00']]);
      const other = await started('Dollars');
      await x.note(
        [{ trip: other.trip, wish: other.wish, amount: '135', count: '10' }],
        'USD',
      );
      assert.match(await x.home(other.trip), /in another currency/u);
      assert.deepEqual(await x.drafts(), [['144.00']]);
      // A bill that says it is a cost of another trip is not for this one.
      const mine = await started('Mine');
      await x.note([
        { trip: other.trip, wish: mine.wish, amount: '135', count: '10' },
      ]);
      await x.home(mine.trip);
      assert.deepEqual(await x.drafts(), [['144.00']]);
    });

    await t.test('who may not read suppliers’ bills is told none', async () => {
      const { trip, wish } = await started('Not told');
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      const at = await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        ({ tenantId, environmentId, principalId }) =>
          Promise.resolve({ tenantId, environmentId, principalId }),
      );
      const restore = await withoutPermission(
        {
          admin: w.pool,
          tenant: at.tenantId,
          environment: at.environmentId,
        } as never,
        { principal: at.principalId } as never,
        `${N}permission.${NOTE}_read`,
      );
      try {
        const said = await x.home(trip);
        assert.match(said, /came in higher than expected; the difference/u);
        assert.doesNotMatch(said, /18\.00|135|15\.00|Ropes on/u);
        // The client's bill is right all the same.
        assert.deepEqual(await x.drafts(), [['144.00', '18.00']]);
        assert.deepEqual(await x.issue(), ['144.00', '18.00']);
        assert.doesNotMatch((await x.bills())[0]!.text, /135|120/u);
      } finally {
        await restore();
      }
    });
  }),
);
