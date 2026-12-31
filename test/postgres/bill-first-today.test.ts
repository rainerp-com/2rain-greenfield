// postgres-suite: postgres-750 (estimate 200 s)
/**
 * BILL-FIRST-1, before anything was built: what stands today, on made-up record
 * types. The supplier's paper leads to the order, the arrival and the bill by
 * the company's own buttons, in several presses; an arrival may be a week late;
 * and goods that came without an order stand as owed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NO_CALENDAR } from '../../packages/canonical-model/src/calendar-words.js';
import { saidOf } from '../helpers/page-says.js';
import { withoutCalendar } from '../helpers/without-calendar.js';
import {
  billFirstDesign,
  D,
  id,
  looseArrivals,
  R,
} from '../helpers/bill-first-design.js';
import {
  ago,
  dayOf,
  instantOf,
  withBillFirst,
} from '../helpers/bill-first-world.js';

test('BILL-FIRST-1: what stands today', async (t) => {
  await withBillFirst(
    'bill-first-today',
    looseArrivals(billFirstDesign()),
    async (w) => {
      await w.books.enable(w.operation.receive);
      const loose = id('operation', `${D.arrival}_action_receive_stock`);
      await w.books.enable(loose);
      const came = ago(4);
      const dated = dayOf(ago(1));

      await t.test('from the paper to the books, press by press', async () => {
        const paper = await w.paper(await w.item('REED'), { dated });
        const order = await w.make(R.paper, paper, R.order);
        await w.move(R.order, order, 'open');
        const arrival = await w.make(R.order, order, R.arrival);
        await w.edit(R.arrival, arrival, { received_at: instantOf(came) });
        await w.move(R.arrival, arrival, 'mark_ready');
        await w.confirm(arrival, w.operation.receive);
        const bill = await w.make(R.arrival, arrival, R.bill);
        await w.edit(R.bill, bill, { document_date: dated });
        await w.confirm(bill, w.operation.issue);
        assert.deepEqual(await w.journal(), [
          `${dayOf(came)}: inventory_asset 12000, accrued_liability -12000`,
          `${dated}: accrued_liability 12000, payable -12000`,
        ]);
        await w.agree('press by press');
      });

      await t.test(
        'an arrival is taken in seven days late, not eight',
        async () => {
          for (const [days, words] of [
            [8, /exceeds the 7 day backdate window|more than 7 days/u],
            [7, null],
          ] as const) {
            const paper = await w.paper(await w.item(`LATE${String(days)}`));
            const order = await w.make(R.paper, paper, R.order);
            await w.move(R.order, order, 'open');
            const arrival = await w.make(R.order, order, R.arrival);
            await w.edit(R.arrival, arrival, {
              received_at: instantOf(ago(days)),
            });
            await w.move(R.arrival, arrival, 'mark_ready');
            const confirmed = w.confirm(arrival, w.operation.receive);
            if (words) await assert.rejects(confirmed, words);
            else await confirmed;
          }
        },
      );

      await t.test(
        'WORDS-PLAIN: a day before the books, and a moment without a time zone, say so',
        async () => {
          const order = async () => {
            const paper = await w.paper(await w.item(`DAY${w.key()}`));
            const made = await w.make(R.paper, paper, R.order);
            await w.move(R.order, made, 'open');
            return made;
          };
          const start = (day: string) =>
            w.pool.query(
              `UPDATE platform.ledger_companies SET books_start=$1::date WHERE company_id=$2`,
              [day, w.company],
            );
          const arrival = await w.make(R.order, await order(), R.arrival);
          await w.edit(R.arrival, arrival, { received_at: instantOf(ago(3)) });
          await w.move(R.arrival, arrival, 'mark_ready');
          const before = await w.journal();
          await w.pool.query(
            'ALTER TABLE platform.ledger_companies DISABLE TRIGGER USER',
          );
          let refused = '';
          try {
            await start(dayOf(ago(1)));
            refused = await saidOf(w.confirm(arrival, w.operation.receive));
          } finally {
            await start('2020-01-01');
            await w.pool.query(
              'ALTER TABLE platform.ledger_companies ENABLE TRIGGER USER',
            );
          }
          t.diagnostic(refused);
          assert.equal(
            refused,
            "That day is before the day this company's books start, so its stock cannot move then. Nothing was changed. Choose the day the books start, or a later one.",
          );
          assert.deepEqual(await w.journal(), before);

          const open = await order();
          const stamped = await withoutCalendar(w.pool, () =>
            saidOf(w.make(R.order, open, R.arrival)),
          );
          t.diagnostic(stamped);
          assert.ok(stamped.endsWith(`: ${NO_CALENDAR}`), stamped);
          await w.make(R.order, open, R.arrival);
        },
      );

      await t.test('goods without an order stand as owed', async () => {
        const before = await w.journal();
        const item = await w.item('LOOSE');
        const arrival = await w.create(
          D.arrival,
          { name: 'Loose', currency: 'CAD', received_at: instantOf(came) },
          {
            location: w.location,
            paper: await w.paper(item),
            supplier: w.supplierId,
          },
        );
        await w.create(
          `${D.arrival}_lines`,
          {
            line_number: '1',
            description: 'Reeds',
            received: '10',
            unit: 'EA',
            unit_cost: '12',
            amount: '120',
          },
          { parent: arrival, product: item, stock_location: w.location },
        );
        await w.move(D.arrival, arrival, 'mark_ready');
        await w.confirm(arrival, loose);
        assert.deepEqual((await w.journal()).slice(before.length), [
          `${dayOf(came)}: inventory_asset 12000, accrued_liability -12000`,
        ]);
      });
    },
  );
});
