// postgres-suite: postgres-825 (estimate 260 s)
/**
 * BILL-TWICE-1 on PostgreSQL, on types a company made up itself and with no
 * stock in its books: goods of an order and goods that came without one, and
 * each road a bill can take. A button makes the draft, one press books the whole
 * paper, and a yes that was given before comes by every door the gateway knows.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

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
import { COMPANY } from '../agent/agent-world.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';

const AGAIN =
  /nothing of it is left to bill: 10 EA came in; .* has it already/u;

test('BILL-TWICE-1: made-up types, on every road', async (t) => {
  await withBillFirst(
    'bill-twice-made-up',
    looseBills(looseArrivals(bookIt(billFirstDesign()))),
    async (w) => {
      // Its books have begun; its stock is not in them.
      await w.account('5900', 'expense');
      const press = id('operation', `${R.paper}_action_book_it`);
      const issueLoose = id('operation', `${D.bill}_action_issue`);
      const stateOf = async (type: string, bill: string) =>
        /_(draft|open|void)$/u.exec(
          Object.values(
            await w.runtime.entry.run(w.manager, async (view) => {
              const { records } = await w.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: id('query', `${type}_get`),
                arguments: { legalEntityId: COMPANY, recordId: bill } as never,
              });
              return records[0]!.values;
            }),
          ).find(
            (one) =>
              typeof one === 'string' && /_(?:draft|open|void)$/u.test(one),
          ) as string,
        )?.[1];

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
          await assert.rejects(w.confirm(again, w.operation.issue), AGAIN);
          assert.equal(await stateOf(R.bill, again), 'draft');
          // Made void, the arrival's bill is written again.
          await w.voidIt(R.bill, bill!);
          await w.confirm(again, w.operation.issue);
        },
      );

      await t.test(
        'goods without an order, and a yes given before the other bill, by every door',
        async () => {
          const item = await w.item('LOOSE');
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
          const draft = async () => {
            const bill = await w.create(
              D.bill,
              { name: 'Loose bill', currency: 'CAD', document_date: dayOf() },
              { supplier: w.supplierId },
            );
            await w.create(
              `${D.bill}_lines`,
              {
                ...{ line_number: '1', billed: '10', unit: 'EA' },
                ...{ price: '12', amount: '120' },
              },
              { parent: bill, delivery: line, product: item },
            );
            return bill;
          };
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
                t.diagnostic(`${door}: ${error.message}`);
                return AGAIN.test(error.message);
              },
              door,
            );
            assert.equal(await stateOf(D.bill, bill), 'draft', door);
          }
        },
      );
    },
    false,
  );
});
