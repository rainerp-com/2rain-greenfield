// postgres-suite: postgres-165 (estimate 460 s)
/**
 * BATCH-273, joined tests on PostgreSQL: a line that follows its stock when it
 * is saved (TAKEN-LINE-1) beside a supplier who delivers to the customer
 * (DROP-SHIP-1), the pick list (SHOP-STOCK-1) and the plan of what open orders
 * need (MADE-PLAN-1). Goods for the customer lie on no shelf: nothing is held
 * for them. 5 needed with 2 held are 5 needed, once, on every page.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

import { pickListRead } from '../../packages/postgres-provider/src/pick-list-read.js';
import { COMPANY } from '../agent/agent-world.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import {
  CUSTOMER_BILL,
  DIRECT,
  directChange,
  withBilledLines,
  withDirect,
} from '../helpers/direct-delivery-designs.js';
import {
  directBooks,
  directSteps,
  RECEIVE,
  refusal,
  SEND_BACK,
} from '../helpers/direct-delivery-world.js';
import { billAgain, letGo } from '../helpers/let-go.js';
import { PLANNING_DAYS, withoutPlan } from '../helpers/made-plan.js';
import {
  changed,
  companyDay,
  entity,
  JOB,
  ns,
  ORDER,
  orderingChange,
  relation,
} from '../helpers/part-for-record-designs.js';
import { withBills } from '../helpers/part-for-record-books.js';
import {
  partForRecordService,
  partForRecordWorld,
} from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const LINES = `${JOB}_lines`;

test(
  'BATCH-273: a line the supplier delivers, saved while its job is open',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres(
      'batch-273-direct',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          changed(withDirect(true), {
            kind: 'extendLifecycle',
            entity: entity(JOB),
            states: [],
            transitions: [],
            meanings: [{ action: 'Cancel', cancels: true }],
            editableIn: ['Open'],
          }),
          'batch-273-direct',
          connection,
          pool,
        );
        const d = directSteps(w, pool);
        const shelf = async (item: string, quantity: string) => {
          const order = await w.order('Shelf', [{ item, quantity }]);
          await w.receive(
            await w.arrival('Shelf truck', order.recordId, [
              { item, quantity, origin: order.lines[0]!, cost: '20' },
            ]),
          );
        };
        const revision = async (id: string) =>
          (await w.world.read(LINES, id)).revision;
        const before = (action: string, recordId: string) =>
          w.runtime.entry.run(w.manager, async (view) => {
            const operationId = `${ns}operation.${JOB}_action_${action}`;
            return {
              said: await w.runtime.operationGateway.previewMoveWarnings(
                view,
                operationId,
                recordId,
                COMPANY,
              ),
              atEnd: await w.runtime.orderedFor.endsWith(
                view,
                COMPANY,
                operationId,
                recordId,
              ),
            };
          });
        try {
          await t.test(
            'added to an open job it holds nothing, though the shelf has it',
            async () => {
              const item = await w.item('BENCH');
              await shelf(item, '5');
              const job = await d.job('Open job', [[item, '1', false]]);
              const add = async (direct: boolean) =>
                (
                  await w.world.create(
                    LINES,
                    {
                      line_number: direct ? '2' : '3',
                      description: 'Added',
                      needed: '2',
                      ...(direct && { supplier_delivers_it: true }),
                    },
                    { parent: job.recordId, product: item },
                  )
                ).recordId;
              const [delivered, own] = [await add(true), await add(false)];
              assert.deepEqual(
                [await w.heldFor(delivered), await w.heldFor(own)],
                [0, 2],
                'stock is held for goods that go straight to the customer',
              );
              // The mark comes off: from now on it is taken from the shelf.
              await d.change(LINES, delivered, { [DIRECT]: false });
              assert.equal(await w.heldFor(delivered), 2);
            },
          );

          await t.test(
            'what was delivered keeps its line, in words that are true for it',
            async () => {
              const item = await w.item('CHAIR');
              const job = await d.job('Delivered', [[item, '5', true]]);
              const line = job.lines[0]!;
              const order = await w.order('For the site', [
                { item, quantity: '5', for: line },
              ]);
              const arrival = await w.arrival('Site truck', order.recordId, [
                { item, quantity: '3', origin: order.lines[0]!, cost: '80' },
              ]);
              const done = await d.confirm(
                RECEIVE,
                await d.review(RECEIVE, arrival),
              );
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              const words = (cannot: string) =>
                new RegExp(
                  `^Line 1 · CHAIR: 3 EA delivered to the customer and not brought back, so this line cannot ${cannot}\\. First send it back to the supplier from its arrival, or, where the customer brought it back to you, press “.+” on the slip .+\\. Nothing was changed on this line\\.$`,
                  'u',
                );
              assert.match(
                await refusal(w.setNeeded(line, '1')),
                words('be lowered to 1'),
              );
              assert.match(
                await refusal(
                  w.world.invoke(`${LINES}_archive`, {
                    recordId: line,
                    expectedRevision: await revision(line),
                  }),
                ),
                words('be removed'),
              );
              await w.setNeeded(line, '4');

              // After Close it can still be received, after Cancel it cannot.
              const start =
                'Still on order for this record: line 1 · Sample CHAIR, 2 EA on For the site. Unless it is taken off the order, it stays there, and what the supplier delivers to the customer ';
              const close = await before('close', job.recordId);
              assert.deepEqual(close.said, [
                `${start}can still be received for it.`,
              ]);
              assert.deepEqual((await before('cancel', job.recordId)).said, [
                `${start}cannot be received for it any more.`,
              ]);
              // An order line with a confirmed delivery is never removed.
              assert.deepEqual(
                close.atEnd?.lines.map((one) => [
                  one.received,
                  one.receipted,
                  one.direct,
                ]),
                [['3', true, 'still']],
              );
            },
          );

          await t.test(
            'the pick list says 2 here and 3 short, and offers the 2 to nobody else',
            async () => {
              const item = await w.item('SEAL');
              await shelf(item, '2');
              const one = await d.job('Holds two', [[item, '5', false]]);
              const other = await d.job('Has none', [[item, '2', false]]);
              assert.deepEqual(
                [
                  await w.heldFor(one.lines[0]!),
                  await w.heldFor(other.lines[0]!),
                ],
                [2, 0],
              );
              const reader = new pg.Pool({
                ...pool.options,
                user: 'north_star_runtime',
              });
              try {
                const rows = await w.runtime.entry.run(
                  w.manager,
                  async (view) => {
                    const read = pickListRead(reader, w.runtime.queryGateway);
                    const type = (await read.types(view, COMPANY)).find(
                      ({ entityId }) => entityId === entity(JOB),
                    )!;
                    const found = await read.list(view, COMPANY, {
                      type,
                      dayField: null,
                      day: null,
                      recordIds: [other.recordId, one.recordId],
                    });
                    return found.rows;
                  },
                );
                assert.deepEqual(
                  rows
                    .map((row) => [
                      row.record.name,
                      row.take,
                      row.here,
                      row.short,
                    ])
                    .toSorted(),
                  [
                    ['Has none', '2', '0', '2'],
                    ['Holds two', '5', '2', '3'],
                  ],
                );
              } finally {
                await reader.end();
              }
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

test(
  'BATCH-273: the plan counts a line that is held in part once',
  { timeout: 900_000 },
  async () =>
    withEphemeralPostgres(
      'batch-273-plan',
      async ({ connection, pool }) => {
        const holding = changed(withoutPlan(), {
          kind: 'extendLifecycle',
          entity: entity(JOB),
          states: [],
          transitions: [],
          stock: {
            lines: relation(`${LINES}_parent`),
            moves: [
              { action: 'Open', does: 'holds' },
              { action: 'Close', does: 'releases' },
              { action: 'Cancel', does: 'releases' },
            ],
            takeIn: ['Open'],
          },
        });
        const w = await partForRecordService(
          changed(holding, orderingChange(holding)),
          PLANNING_DAYS,
          'batch-273-plan',
          connection,
          pool,
        );
        try {
          const p = buyingPages(w, pool, 'plan');
          const item = await w.item('PART', { lead_time_days: '10' });
          const shelf = await w.order('Shelf', [{ item, quantity: '2' }]);
          await w.receive(
            await w.arrival('Shelf truck', shelf.recordId, [
              { item, quantity: '2', origin: shelf.lines[0]!, cost: '2' },
            ]),
          );
          await w.move(ORDER, shelf.recordId, 'close');
          const job = async (name: string, needed: string) => {
            const { recordId } = await w.world.create(
              JOB,
              { name },
              { location: w.main },
            );
            const line = await w.world.create(
              LINES,
              { line_number: '1', description: 'Part', needed },
              { parent: recordId, product: item },
            );
            await w.move(JOB, recordId, 'open');
            return { recordId, line: line.recordId };
          };
          const figures = async () => {
            const row = p.row(await p.open(), 'PART');
            return [
              'On hand',
              'Promised',
              'On the way',
              'On drafts',
              'Missing',
            ].map((one) => row[one]);
          };
          const one = await job('Holds two', '5');
          const other = await job('Has none', '1');
          assert.equal(await w.heldFor(one.line), 2);
          assert.equal(await w.heldFor(other.line), 0);
          assert.deepEqual(
            await figures(),
            ['2 EA', '6 EA', '0 EA', '0 EA', '4 EA'],
            'a line that is held in part is needed twice, or in part',
          );
          const order = await w.order(
            'For the job',
            [{ item, quantity: '3', for: one.line }],
            true,
          );
          assert.deepEqual(await figures(), [
            '2 EA',
            '6 EA',
            '0 EA',
            '3 EA',
            '1 EA',
          ]);
          // The job ends and its part is taken off the order: the 2 are free
          // for the other job, and nothing is still to come.
          await w.move(JOB, one.recordId, 'close');
          const line = order.lines[0]!;
          w.succeeded(
            await w.world.invoke(`${ORDER}_lines_archive`, {
              recordId: line,
              expectedRevision: (await w.world.read(`${ORDER}_lines`, line))
                .revision,
            }),
          );
          const after = await p.open();
          assert.doesNotMatch(after.text, /PART · .* 3 EA/u);
          assert.equal(await w.heldFor(one.line), 0);
          assert.match(after.text, /Nothing is missing for the open orders/u);
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

test(
  'BATCH-273: a delivery whose bill was voided as not to be billed again is taken back once its lines are due again',
  { timeout: 900_000 },
  () =>
    withEphemeralPostgres(
      'batch-273-undo',
      async ({ connection, pool }) => {
        const sold = withBilledLines();
        const w = await partForRecordWorld(
          withBills(changed(sold, directChange(sold))),
          'batch-273-undo',
          connection,
          pool,
        );
        try {
          await directBooks(w, pool);
          const d = directSteps(w, pool, '50');
          const item = await w.item('CRATE');
          const job = await d.job('Job 1', [[item, '5', true]]);
          const order = await w.order('Order 1', [
            { item, quantity: '5', for: job.lines[0]!, rate: '20' },
          ]);
          const truck = await w.arrival('Truck 1', order.recordId, [
            { item, quantity: '5', origin: order.lines[0]!, cost: '20' },
          ]);
          await d.confirm(RECEIVE, await d.review(RECEIVE, truck));
          w.succeeded(
            await w.press(
              `${ns}operation.${JOB}_${CUSTOMER_BILL.replace('custom_', '')}_generate`,
              {
                recordId: job.recordId,
                expectedRevision: (await w.world.read(JOB, job.recordId))
                  .revision,
              },
            ),
          );
          const { rows } = await pool.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${w.table(entity(CUSTOMER_BILL)).name} WHERE archived_at IS NULL`,
          );
          const bill = rows[0]!.id;
          await d.change(CUSTOMER_BILL, bill, {
            [`${ns}field.${CUSTOMER_BILL}_document_date`]: companyDay(),
          });
          await w.posted(`${ns}operation.${CUSTOMER_BILL}_action_issue`, bill);
          const back = await w.sendBack(truck, [order.lines[0]!], ['5']);
          const undo = async () =>
            d.confirm(SEND_BACK, await d.review(SEND_BACK, back));
          assert.match(await refusal(undo()), /Void that invoice first/u);
          await letGo(w.world, CUSTOMER_BILL, bill);
          const said = await refusal(undo());
          assert.match(
            said,
            /A voided invoice left these goods of the customer of Job 1 marked as not to be billed again.*choose “Bill it again” first/u,
            'the refusal asks to void an invoice that is void',
          );
          assert.doesNotMatch(said, /Void that invoice first/u);
          await billAgain(w.world, CUSTOMER_BILL, bill);
          assert.equal((await undo()).outcome, 'succeeded');
          assert.equal(await d.cost(job.recordId), '0.00');
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
