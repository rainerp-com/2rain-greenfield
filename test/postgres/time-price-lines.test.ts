// postgres-suite: postgres-912 (estimate 220 s)
/**
 * TIME-PRICE-1 on PostgreSQL, a line of a bill that is worked out from its
 * other lines: 6 % small materials on 500.00 is 30.00, and 2.50 for each of 8
 * hours is 20.00. It follows every press, is asked again at Issue, gives way
 * to a line a person typed, and is credited with what it came from.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { withAllParts } from '../helpers/books-design.js';
import { BILL, JOB } from '../helpers/proof-jobs.js';
import { workshop } from '../helpers/proof2-repair-shop.js';
import { COST } from '../helpers/proof2-repair-stock-steps.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';
import { billing, COSTS } from '../helpers/stage-bills-shop.js';
import { workedBills, WORKED_SHOP } from '../helpers/time-price-lines.js';

test('lines that are worked out from the others', { timeout: 900_000 }, (t) =>
  withRepairWorld(
    'time-price-lines',
    WORKED_SHOP,
    async (world) => {
      const w = await workshop(world);
      const b = billing(w);
      const { said, lineOf, credit, refused, unread } = workedBills(w);
      const garden = async (name: string) => {
        const { id } = await w.job(name, [], { values: { typed_rate: '64' } });
        return id;
      };
      /** 300.00 and 200.00 of ordinary costs, billed. */
      const costs = async (name: string) => {
        const id = await garden(name);
        const first = await b.cost(id, 'Hedge', '300', 'ordinary');
        const second = await b.cost(id, 'Lawn', '200', 'ordinary');
        const { documentId, notes } = await w.button(id, COSTS);
        return { id, first, second, bill: documentId!, notes: notes ?? [] };
      };

      await t.test('6 % of 500.00, then 2.50 for each of 8 hours', async () => {
        const { id, bill, notes } = await costs('Garden');
        assert.deepEqual(await said(bill), [
          ['300.00', 'Hedge'],
          ['200.00', 'Lawn'],
          ['30.00', 'Small materials, 6 % of 500.00'],
        ]);
        assert.match(
          notes.join(' '),
          /Small materials, 6 % of 500\.00: CAD 30\.00/u,
        );
        await w.clocked(id, 480);
        assert.equal((await w.button(id, w.TIME)).documentId, bill);
        const all = await said(bill);
        assert.deepEqual(
          all.map(([amount]) => amount),
          ['512.00', '300.00', '200.00', '30.00', '20.00'],
        );
        assert.equal(all[4]![1], 'Van, 8 h at 2.50 an hour');
        // Again: nothing is made twice, and neither is counted itself.
        assert.match(await w.said(w.button(id, COSTS)), /Nothing new to bill/u);
        assert.deepEqual(await said(bill), all);
        assert.equal(await w.issue(BILL, bill), '1062.00');
      });

      await t.test('a line more, or less, makes it again', async () => {
        const { id, second, bill } = await costs('Changed');
        await b.cost(id, 'Odd job', '33.35', 'ordinary');
        await w.button(id, COSTS);
        // 6 % of 533.35 is 32.001.
        assert.deepEqual((await said(bill)).at(-1), [
          '32.00',
          'Small materials, 6 % of 533.35',
        ]);
        assert.equal(await w.archive(COST, second), 'succeeded');
        await w.button(id, COSTS);
        assert.deepEqual(await said(bill), [
          ['300.00', 'Hedge'],
          ['33.35', 'Odd job'],
          ['20.00', 'Small materials, 6 % of 333.35'],
        ]);
        assert.equal(await w.issue(BILL, bill), '353.35');
      });

      await t.test('typed by a person: not worked out beside it', async () => {
        const id = await garden('Typed');
        await b.cost(id, 'Hedge', '300', 'ordinary');
        await b.cost(id, 'Small materials', '12', 'extra');
        const { documentId, notes } = await w.button(id, COSTS);
        assert.deepEqual(await said(documentId!), [
          ['300.00', 'Hedge'],
          ['12.00', 'Small materials'],
        ]);
        assert.match(
          notes!.join(' '),
          /a line of that kind that a person typed/u,
        );
      });

      await t.test('typed after the draft: it is not issued so', async () => {
        const { id, bill } = await costs('Typed late');
        const typed = await b.cost(id, 'Small materials', '12', 'extra');
        assert.match(
          await refused(w.issue(BILL, bill)),
          /“Small materials” on this draft is worked out.*Press “Bill costs” again/u,
        );
        await w.button(id, COSTS);
        assert.deepEqual(
          (await said(bill)).map(([amount]) => amount),
          ['300.00', '200.00', '12.00'],
        );
        // And back: the typed line gone, 30.00 again.
        assert.equal(await w.archive(COST, typed), 'succeeded');
        await w.button(id, COSTS);
        assert.deepEqual(
          (await said(bill)).map(([amount]) => amount),
          ['300.00', '200.00', '30.00'],
        );
        assert.equal(await w.issue(BILL, bill), '530.00');
      });

      await t.test('an agreed total stands alone', async () => {
        const { id, bill } = await costs('Agreed');
        await b.cost(id, 'All of it', '450', 'agreed_total');
        await w.button(id, COSTS);
        const now = (await said(bill)).map(([amount]) => amount);
        assert.deepEqual(now, ['450.00']);
        assert.equal(await w.issue(BILL, bill), '450.00');
      });

      await t.test('credited with what it came from', async () => {
        const { bill } = await costs('Credited');
        assert.equal(await w.issue(BILL, bill), '530.00');
        const lawn = await lineOf(bill, '200.00');
        const hedge = await lineOf(bill, '300.00');
        const worked = await lineOf(bill, '30.00');
        const one = await credit(bill, [[lawn, '200.00']]);
        assert.match(
          await refused(one.issue()),
          /its part goes back with them: CAD 12\.00 of “Small materials”/u,
        );
        // Who may not read the invoice is not told what it says.
        const plain = await unread(() => refused(one.issue()));
        assert.doesNotMatch(plain, /12\.00|Small materials/u);
        await one.add(worked, '12.00');
        assert.equal(await one.issue(), '212.00');
        // Half of the other line: 150.00 less is 9.00 less; the rest is 9.00.
        const two = await credit(bill, [
          [hedge, '150.00'],
          [worked, '8.99'],
        ]);
        assert.match(
          await refused(two.issue()),
          /CAD 0\.01 of “Small materials”/u,
        );
        await two.add(worked, '0.01');
        assert.equal(await two.issue(), '159.00');
        const three = await credit(bill, [
          [hedge, '150.00'],
          [worked, '9.00'],
        ]);
        assert.equal(await three.issue(), '159.00');
      });

      await t.test(
        'told in figures only to who may read the bill',
        async () => {
          const id = await garden('Not told');
          await b.cost(id, 'Hedge', '500', 'ordinary');
          const { notes } = await unread(() => w.button(id, COSTS));
          assert.doesNotMatch(notes!.join(' '), /30\.00|500\.00|6 %/u);
        },
      );

      await t.test('void: all of it is billed again, once', async () => {
        const { id, bill } = await costs('Void');
        await w.issue(BILL, bill);
        assert.equal(await w.voided(BILL, bill), 'done');
        const { documentId } = await w.button(id, COSTS);
        assert.deepEqual(
          (await said(documentId!)).map(([amount]) => amount),
          ['300.00', '200.00', '30.00'],
        );
      });

      await t.test('completed and undone in one press', async () => {
        const id = await garden('Stage');
        await b.fresh();
        await b.cost(id, 'Hedge', '500', 'ordinary');
        await w.clocked(id, 480);
        await b.complete(id);
        assert.deepEqual(await b.amounts(), [
          ['512.00', '500.00', '30.00', '20.00'],
        ]);
        await b.undone(id);
        assert.deepEqual(await b.amounts(), []);
        assert.equal(await w.state(JOB, id), 'open');
      });
    },
    (authored) => Object.assign(authored, withAllParts(authored)),
  ),
);
