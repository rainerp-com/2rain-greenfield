// postgres-suite: postgres-853 (estimate 120 s)
/**
 * BILL-TWICE-1 on PostgreSQL, on types a company made up itself and with no
 * stock in its books: goods of an order and goods that came without one, and
 * each road a bill can take. A button makes the draft, one press books the whole
 * paper, and a yes that was given before comes by every door the gateway knows.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { draftReceiptPayable } from '../../packages/customization/src/index.js';
import { changed } from '../helpers/part-for-record-designs.js';
import {
  billFirstDesign,
  bookIt,
  D,
  id,
  looseArrivals,
  looseBills,
  R,
} from '../helpers/bill-first-design.js';
import {
  ago,
  dayOf,
  instantOf,
  withBillFirst,
} from '../helpers/bill-first-world.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';

/** A second type of bill for the same arrivals: it draws numbers of its own. */
const OTHER = 'custom_late_bills';
const withLateBills = (design: ReturnType<typeof looseBills>) =>
  changed(
    design,
    draftReceiptPayable(design, 'Late bills', {
      target: id('entity', `${D.arrival}_lines`),
      account: id('entity', 'party'),
      product: id('entity', 'item'),
      prefix: 'LT',
      comparison: {
        arrivalAccountRelationId: id('relation', `${D.arrival}_supplier`),
      },
    }),
  );
const AGAIN =
  /nothing of it is left to bill: 10 EA came in; .* has it already/u;

test('BILL-TWICE-1: made-up types, on every road', async (t) => {
  await withBillFirst(
    'bill-twice-made-up',
    withLateBills(looseBills(looseArrivals(bookIt(billFirstDesign())))),
    async (w) => {
      // Its books have begun; its stock is not in them.
      await w.account('5900', 'expense');
      const press = id('operation', `${R.paper}_action_book_it`);
      const issueLoose = id('operation', `${D.bill}_action_issue`);
      const stateOf = async (type: string, bill: string) => {
        const { rows } = await w.pool.query<Record<string, unknown>>(
          `SELECT * FROM north_star_module.${physicalNameFor('table', id('entity', type))} WHERE record_id=$1`,
          [bill],
        );
        const states = Object.values(rows[0]!).flatMap(
          (one) => /_(draft|open|void)$/u.exec(String(one))?.[1] ?? [],
        );
        assert.equal(states.length, 1);
        return states[0];
      };

      await t.test(
        'the whole paper in one press, and the button of its arrival once more',
        async () => {
          const paper = await w.paper(await w.item('REED'));
          await w.move(R.paper, paper, 'check');
          const [bills, arrivals] = [
            await w.all(R.bill),
            await w.all(R.arrival),
          ];
          await w.say(await w.look(paper, press), press);
          const news = async (type: string, before: readonly string[]) =>
            (await w.all(type)).filter((one) => !before.includes(one));
          const [bill] = await news(R.bill, bills);
          const [arrival] = await news(R.arrival, arrivals);
          assert.equal(await stateOf(R.bill, bill!), 'open');
          const again = await w.make(R.arrival, arrival!, R.bill);
          await w.edit(R.bill, again, { document_date: dayOf() });
          await assert.rejects(
            w.confirm(again, w.operation.issue),
            AGAIN,
            'BILL-TWICE-1 once: the button of the arrival billed it again',
          );
          assert.equal(await stateOf(R.bill, again), 'draft');
          // Made void, the arrival's bill is written again.
          await w.voidIt(R.bill, bill!);
          await w.confirm(again, w.operation.issue);
        },
      );

      /** 10 at 12.00 that came without an order, and a draft bill of them. */
      const loose = async (sku: string) => {
        const item = await w.item(sku);
        const arrival = await w.create(
          D.arrival,
          { name: 'Loose', currency: 'CAD', received_at: instantOf(ago(4)) },
          {
            location: w.location,
            paper: await w.paper(item),
            supplier: w.supplierId,
          },
        );
        const line = await w.create(
          `${D.arrival}_lines`,
          {
            ...{ line_number: '1', description: 'Reeds', received: '10' },
            ...{ unit: 'EA', unit_cost: '12', amount: '120' },
          },
          { parent: arrival, product: item, stock_location: w.location },
        );
        await w.move(D.arrival, arrival, 'mark_ready');
        await w.confirm(
          arrival,
          id('operation', `${D.arrival}_action_receive_stock`),
        );
        return async (type: string = D.bill) => {
          const bill = await w.create(
            type,
            { name: 'Loose bill', currency: 'CAD', document_date: dayOf() },
            { supplier: w.supplierId },
          );
          await w.create(
            `${type}_lines`,
            {
              ...{ line_number: '1', billed: '10', unit: 'EA' },
              ...{ price: '12', amount: '120' },
            },
            { parent: bill, delivery: line, product: item },
          );
          return bill;
        };
      };
      const issueOf = (type: string) => id('operation', `${type}_action_issue`);

      await t.test(
        'goods without an order, and a yes given before the other bill, by every door',
        async () => {
          const draft = await loose('LOOSE');
          const doors = [
            'UI',
            'API',
            'AGENT',
            'IMPORT',
            'WORKFLOW',
            'SYSTEM',
          ] as const;
          const read = [];
          for (const door of doors)
            read.push({
              door,
              bill: await draft(),
            });
          const looked = [];
          for (const one of read)
            looked.push({ ...one, seen: await w.review(one.bill, issueLoose) });
          await w.confirm(await draft(), issueLoose);
          for (const { door, bill, seen } of looked) {
            await assert.rejects(
              w.runtime.entry.run(w.manager, (view) =>
                w.runtime.operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: issueLoose,
                    input: seen.review.input,
                    confirmationGrant: seen.grant,
                    idempotencyKey: randomUUID(),
                  },
                  w.runtime.operationMediation.issueInvocation(view, door),
                ),
              ),
              (error: Error) => {
                // A file makes drafts; nothing is ever issued by one.
                const said =
                  door === 'IMPORT' ? /unavailable for import/u : AGAIN;
                assert.match(error.message, said, door);
                return true;
              },
              `BILL-TWICE-1 once: billed again by the door ${door}`,
            );
            assert.equal(await stateOf(D.bill, bill), 'draft', door);
          }
        },
      );

      await t.test(
        'two types of bill at one moment: the second one counts the first',
        async () => {
          // Each type draws its first number, so that its series has a row.
          for (const type of [D.bill, OTHER])
            await w.confirm(await (await loose(type))(type), issueOf(type));
          const draft = await loose('AT ONCE');
          const read = [];
          for (const type of [D.bill, OTHER]) {
            const bill = await draft(type);
            read.push({
              type,
              bill,
              seen: await w.review(bill, issueOf(type)),
            });
          }
          // Somebody holds both number series, so each press gets as far as it
          // can go before the other one is over: past the count of what is
          // billed, if nothing makes it wait there.
          const holder = await w.pool.connect();
          const waiting = async () =>
            Number(
              (
                await w.pool.query<{ n: string }>(
                  `SELECT count(*) AS n FROM pg_stat_activity
                    WHERE datname=current_database() AND wait_event_type='Lock'`,
                )
              ).rows[0]!.n,
            );
          let presses: Promise<string>[] = [];
          try {
            await holder.query('BEGIN');
            await holder.query(
              'SELECT FROM platform.open_item_number_counters FOR UPDATE',
            );
            presses = read.map(({ type, seen }) =>
              w.post(seen, issueOf(type)).then(
                ({ outcome }) => outcome as string,
                (error: unknown) => String((error as Error).message),
              ),
            );
            for (
              let looks = 0;
              (await waiting()) < 2 && looks < 200;
              looks += 1
            )
              await new Promise((done) => setTimeout(done, 50));
            assert.equal(await waiting(), 2, 'both presses are under way');
          } finally {
            await holder.query('ROLLBACK');
            holder.release();
          }
          const said = await Promise.all(presses);
          const states = await Promise.all(
            read.map(({ type, bill }) => stateOf(type, bill)),
          );
          assert.deepEqual(
            [...states].sort(),
            ['draft', 'open'],
            'BILL-TWICE-1 at one moment: one delivery was billed by two people',
          );
          assert.match(said.join(' | '), AGAIN);
        },
      );
    },
    false,
  );
});
