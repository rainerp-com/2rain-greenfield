// postgres-suite: postgres-852 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL: one paper of a supplier comes into stock and into
 * the books once: also after its bill was made void, after it was done by hand,
 * and when two people book the same one at the same moment.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  billFirstDesign,
  bookIt,
  id,
  onePaper,
  R,
} from '../helpers/bill-first-design.js';
import { ago, dayOf, withBillFirst } from '../helpers/bill-first-world.js';

const book = id('operation', `${R.paper}_action_book_it`);

test('BILL-FIRST-1: the same paper twice', async (t) => {
  await withBillFirst(
    'bill-first-same-paper',
    onePaper(bookIt(billFirstDesign())),
    async (w) => {
      await w.books.enable(w.operation.receive);
      const item = await w.item('REED');
      const paper = async (number: string, of = w.supplierId) => {
        const record = await w.paper(item, { number, of });
        await w.move(R.paper, record, 'check');
        return record;
      };
      const press = async (record: string) => {
        await w.say(await w.look(record, book), book);
      };
      const byHand = (record: string) => w.move(R.paper, record, 'go_by_hand');
      /** Refused, whichever way it is dealt with, and nothing was written. */
      const refused = async (record: string, words: RegExp) => {
        const before = await w.journal();
        const arrivals = await w.all(R.arrival);
        const looked = await w.look(record, book);
        assert.equal(looked.grant, undefined, 'a yes was offered');
        assert.match(
          JSON.stringify(looked.review, (_key, value: unknown) =>
            value instanceof Error ? value.message : value,
          ),
          words,
        );
        await assert.rejects(byHand(record), words);
        assert.deepEqual(await w.journal(), before);
        assert.deepEqual(await w.all(R.arrival), arrivals);
      };

      await t.test('after its bill was made void', async () => {
        const [bills, arrivals] = [await w.all(R.bill), await w.all(R.arrival)];
        const first = await paper('INV-7');
        await press(first);
        await refused(await paper('INV-7'), /Another Reed papers? record/u);
        const newOf = async (type: string, before: readonly string[]) => {
          const found = (await w.all(type)).filter(
            (one) => !before.includes(one),
          );
          assert.equal(found.length, 1);
          return found[0]!;
        };
        const bill = await newOf(R.bill, bills);
        const arrival = await newOf(R.arrival, arrivals);
        await w.voidIt(R.bill, bill);
        await w.move(R.paper, first, 'take_back');
        // The goods still stand: a second paper would bring them in again.
        await refused(await paper(' inv-7 '), /is Bill void already/u);
        // The arrival that stands makes the next bill.
        const again = await w.make(R.arrival, arrival, R.bill);
        await w.edit(R.bill, again, { document_date: dayOf(ago(1)) });
        await w.confirm(again, w.operation.issue);
        const cents = (legs: readonly string[]) =>
          legs
            .flatMap((one) => [...one.matchAll(/(\w+) (-?\d+)/gu)])
            .reduce<Record<string, number>>((sum, [, account, amount]) => {
              sum[account!] = (sum[account!] ?? 0) + Number(amount);
              return sum;
            }, {});
        assert.deepEqual(
          cents((await w.journal()).map((one) => one.slice(12))),
          { inventory_asset: 12000, accrued_liability: 0, payable: -12000 },
          'the goods and the bill stand once',
        );
        await w.agree('billed again');
      });

      await t.test('after it was done by hand', async () => {
        await byHand(await paper('INV-8'));
        await refused(await paper('INV-8'), /is By hand already/u);
      });

      await t.test('another supplier may use the number', async () => {
        await press(await paper('INV-8', await w.supplier('OTHER')));
        await w.agree('another supplier');
      });

      await t.test('two papers of one number at the same moment', async () => {
        const papers = [await paper('INV-9'), await paper('INV-9')];
        const before = (await w.journal()).length;
        const looked = [];
        for (const one of papers) looked.push(await w.look(one, book));
        const ends = await Promise.allSettled(
          looked.map((one) => w.say(one, book)),
        );
        assert.deepEqual(ends.map(({ status }) => status).sort(), [
          'fulfilled',
          'rejected',
        ]);
        assert.equal((await w.journal()).length, before + 2);
      });

      await t.test('two done by hand at the same moment', async () => {
        const papers = [await paper('INV-10'), await paper('INV-10')];
        const blocker = await w.pool.connect();
        const waits = async () =>
          (
            await w.pool.query(
              `SELECT FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`,
            )
          ).rowCount!;
        try {
          await blocker.query('BEGIN');
          // The first is through its check and stops before it is done.
          await blocker.query(
            'LOCK TABLE platform.trust_business_change_documents IN SHARE MODE',
          );
          const first = byHand(papers[0]!);
          while (!(await waits())) await sleep(25);
          const second = byHand(papers[1]!).then(
            () => 'taken',
            () => 'refused',
          );
          await Promise.race([second, sleep(5_000)]);
          await blocker.query('COMMIT');
          await first;
          assert.equal(await second, 'refused', 'both were taken');
        } finally {
          await blocker.query('ROLLBACK');
          blocker.release();
        }
      });
    },
  );
});
