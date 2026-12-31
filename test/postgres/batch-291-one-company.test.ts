// postgres-suite: postgres-871 (estimate 210 s)
/**
 * BATCH-291: the pieces in ONE company of its own types, every figure by hand.
 * Paint: 10 on the shelf, lots L-1 and L-2 of 5 each. A customer is promised 12.
 * With nothing held 12 - 10 = 2 are missing. L-1 is held: 5 can be used, so 7.
 * "Order" makes the draft: 7 at 4.00 is 28.00. At six in the morning a clock
 * starts the company's own workflow for it, once, and it reads 28.00. That is
 * above 20.00, so after the yard the books say yes, and only then it opens.
 * 5 + 7 = 12: nothing is missing any more.
 * Sand: 5 in a bin of the yard, 5 promised. The yard is held, so 0 can be used
 * and 5 are missing, although a place of this company also has a link "Parent"
 * to its cost places.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { TO_ORDER } from '../../packages/canonical-model/src/buying-needs-source.js';
import { MANAGER } from '../helpers/line-stock-world.js';
import {
  BOOKS,
  countDrafts,
  oneCompany,
  OPEN,
  TOTAL,
  YARD,
} from '../helpers/batch-291-design.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import {
  ARRIVAL,
  companyDay,
  field,
  JOB,
  ns,
  ORDER,
  relation,
} from '../helpers/part-for-record-designs.js';
import { partForRecordStepsOf } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { readSourceView } from '../helpers/source-lists.js';
import { HELD, holdsBy, STOCK } from '../helpers/stock-hold-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import {
  clockDesk,
  COMPANY,
  errandDesign,
  tallyType,
} from '../helpers/workflow-clock-desk.js';

test(
  'BATCH-291: held stock, what must be ordered, a start by the clock and two steps of approval in one company',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'batch-291',
      async ({ connection, pool }) => {
        const desk = await clockDesk(
          connection,
          pool,
          'batch-291',
          [],
          [],
          oneCompany,
        );
        // The pages of the same business, for the press on its list.
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'batch-291',
          port: 0,
          compiledApplication: oneCompany([tallyType, ...errandDesign])
            .compiled as never,
        });
        try {
          const { runtime, tenantId, environmentId } = desk;
          const w = await partForRecordStepsOf(
            runtime as never,
            connection,
            pool,
          );
          await partForRecordBooks(w, pool);
          const scope = { tenantId, environmentId };
          await switchStockTracking(
            pool,
            scope,
            await seatStaffAccount(pool, scope, 'staff-owner'),
            COMPANY,
          );
          const m = madeSteps(w);
          const { movements, moved } = enoughSteps(w, pool, m);
          const manager = await runtime.entry.run(
            MANAGER,
            async (view) => view.principalId,
          );
          const paint = await w.item('PAINT', {
            tracking: `${ns}option.item_tracking_batch`,
            lead_time_days: '7',
            preferred_supplier_id: w.supplier,
          });
          // Orders of this company need a yes: this one of 10 at 1.00 the yard's.
          const answers = [
            ['orders', 'approve_open'],
            ['orders', 'action_open'],
            ['orders', 'read'],
            ['orders_lines', 'read'],
          ] as const;
          const people = {
            yard: await desk.somebody('Yan', { key: YARD, may: answers }),
            books: await desk.somebody('Bea', { key: BOOKS, may: answers }),
          };
          const waiting = async (order: string) =>
            (
              await pool.query<{ id: string; role: string; step: number }>(
                `SELECT approval_id::text AS id, approver_role_key AS role, (staged_input#>>'{approvalStep,step}')::integer AS step
                   FROM platform.record_move_approvals WHERE record_id=$1 AND status='PENDING' AND withdrawn_at IS NULL ORDER BY 3`,
                [order],
              )
            ).rows;
          const revision = async (order: string) =>
            (await w.world.read(ORDER, order)).revision;
          const ask = async (order: string) =>
            runtime.entry.run(MANAGER, async (view) =>
              runtime.recordApprovals.submit(
                view,
                OPEN,
                { recordId: order, expectedRevision: await revision(order) },
                COMPANY,
              ),
            );
          const says = async (who: keyof typeof people, approval: string) =>
            runtime.recordApprovals.decide(
              await desk.gateway.loadView(people[who]),
              approval,
              'APPROVED',
              'ok',
            );
          const press = async (order: string) =>
            w.world
              .invoke(`${ORDER}_action_open`, {
                recordId: order,
                expectedRevision: await revision(order),
              })
              .then(
                (done) => String(done.outcome),
                (error: { code?: string }) => String(error.code ?? error),
              );

          /** Bought at 1.00 and in at this place, an entry for each lot of 5. */
          const delivered = async (
            name: string,
            item: string,
            place: string,
            lots: readonly (string | null)[],
          ) => {
            const order = await w.order(
              name,
              [{ item, quantity: String(5 * lots.length), rate: '1' }],
              true,
            );
            await ask(order.recordId);
            const [yard] = await waiting(order.recordId);
            assert.equal(await says('yard', yard!.id), 'decided');
            assert.deepEqual(
              await waiting(order.recordId),
              [],
              'the books are asked for 10.00 or less',
            );
            assert.equal(await press(order.recordId), 'succeeded');
            const arrival = await w.world.create(
              ARRIVAL,
              {
                name: 'Truck',
                currency: 'CAD',
                received_at: {
                  schemaVersion: 'northstar.date-time-value/v1',
                  civil: `${companyDay(-1)}T12:00`,
                },
              },
              { source: order.recordId, location: place },
            );
            for (const [at, lot] of lots.entries())
              await w.world.create(
                `${ARRIVAL}_lines`,
                {
                  line_number: String(at + 1),
                  description: 'Entry',
                  arrived: '5',
                  unit: 'EA',
                  unit_cost: '1',
                  ...(lot && { lot_or_serial: lot }),
                },
                {
                  parent: arrival.recordId,
                  product: item,
                  origin: order.lines[0]!,
                  stock_location: place,
                },
              );
            await w.move(ARRIVAL, arrival.recordId, 'mark_ready');
            await w.receive(arrival.recordId);
            await w.move(ORDER, order.recordId, 'close');
          };
          await delivered('Shelf', paint, w.main, ['L-1', 'L-2']);
          await m.sale('Twelve', [[paint, '12']], companyDay(5));

          /** The row of a thing in "What to order", as its page reads it. */
          const missing = async (item = paint) => {
            const { rows } = await runtime.entry.run(MANAGER, (view) =>
              readSourceView(
                runtime.queryGateway,
                view as never,
                `${ns}surface.custom_what_to_order_list`,
                'All',
                COMPANY,
              ),
            );
            const row = rows.find(({ values }) =>
              String(values[TO_ORDER.item]).endsWith(item),
            );
            return (
              row && {
                need: row.values[TO_ORDER.need],
                usable: row.values[TO_ORDER.usable],
                coming: row.values[TO_ORDER.onOrder],
              }
            );
          };
          const holds = await holdsBy(pool, {
            tenant: tenantId,
            environment: environmentId,
            principal: manager,
          });

          await t.test('10 there and 12 promised: 2 are missing', async () => {
            assert.deepEqual(await missing(), {
              need: '2',
              usable: '10',
              coming: '0',
            });
          });
          await t.test('5 of them held: 7 are missing', async () => {
            await holds.hold({ item: paint, lot: 'L-1' });
            assert.deepEqual(await missing(), {
              need: '7',
              usable: '5',
              coming: '0',
            });
          });

          // Whoever sets the clock may do what the manager may, and stop a run.
          const ada = await desk.approver();
          await desk.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
             SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,legal_entity_id FROM platform.current_policy_memberships
              WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL
             ON CONFLICT DO NOTHING`,
            [ada.principalId, manager],
          );
          let made = '';
          await t.test('“Order” makes one draft of 7 at 4.00', async () => {
            const p = buyingPages({ ...w, origin: app.baseUrl } as never, pool);
            const asked = await p.ask(await p.open(), [paint]);
            assert.equal(asked.fields[`quantity_${paint}`], '7', asked.text);
            const review = await p.read(asked, {
              [`price_${paint}`]: '4',
              [`currency_${paint}`]: 'CAD',
              place: w.main,
            });
            assert.match((await p.confirm(review)).text, /Done: 1 row/u);
            const drafts = (await p.stored(paint)).filter(
              ({ state }) => state === 'draft',
            );
            assert.deepEqual(
              drafts.map(({ quantity, price, amount }) => [
                quantity,
                price,
                Number(amount),
              ]),
              [['7', '4', 28]],
            );
            const lines = w.table(`${ns}entity.${ORDER}_lines`);
            const { rows } = await pool.query<{ id: string }>(
              `SELECT ${lines.link(relation(`${ORDER}_lines_parent`))}::text AS id FROM ${lines.name}
                WHERE ${lines.link(relation(`${ORDER}_lines_product`))}=$1 AND ${lines.column(field(`${ORDER}_lines_requested`))}=7`,
              [paint],
            );
            assert.equal(rows.length, 1);
            made = rows[0]!.id;
            const { values } = await w.world.read(ORDER, made);
            assert.equal(Number(values[TOTAL]), 28);
          });

          await t.test(
            'at six in the morning the workflow of the company looks at it, once, and never at the open one',
            async () => {
              const flow = countDrafts();
              await desk.automate(flow);
              const clock = await desk.set(ada, flow.workflowId, {
                rule: {
                  pattern: {
                    kind: 'weekly',
                    weekdays: [1, 2, 3, 4, 5, 6, 7],
                    everyWeeks: 1,
                  },
                  at: '06:00',
                  start: '2026-01-01',
                },
              });
              const { rows } = await desk.query(
                `SELECT to_char(next_due_at AT TIME ZONE 'America/Edmonton','HH24:MI') AS at FROM platform.schedules WHERE (tenant_id,environment_id,schedule_id)=($1,$2,$3)`,
                [clock],
              );
              assert.equal(rows[0]?.at, '06:00');
              const day = await desk.today();
              await desk.due(clock, day);
              await Promise.all([desk.look(), desk.look()]);
              await desk.work();
              const runs = await desk.clockRuns(clock);
              assert.deepEqual(
                runs.map((run) => [run.status, run.day, run.record]),
                [['COMPLETED', day, made]],
                JSON.stringify(runs),
              );
              assert.deepEqual(
                (await desk.made()).map(({ name, found }) => [
                  name,
                  Number(found),
                ]),
                [[made, 28]],
              );
            },
          );

          await t.test(
            '28.00 is above 20.00: first the yard, then the books, and only then it opens',
            async () => {
              assert.equal(await press(made), 'MODULE_MOVE_APPROVAL_REQUIRED');
              await ask(made);
              const [one, ...others] = await waiting(made);
              assert.deepEqual([one?.role, others], [YARD, []]);
              assert.notEqual(
                await says('books', one!.id).catch(() => 'refused'),
                'decided',
                'the books gave the yes of the yard',
              );
              assert.equal(await says('yard', one!.id), 'nextStep');
              assert.equal(
                await press(made),
                'MODULE_MOVE_APPROVAL_REQUIRED',
                'one of two was enough',
              );
              const [two] = await waiting(made);
              assert.equal(two?.role, BOOKS);
              assert.equal(await says('books', two!.id), 'decided');
              assert.equal(await press(made), 'succeeded');
            },
          );

          await t.test(
            '5 to use and 7 on the way are 12, so nothing is missing; one more promised is 1, and none once the lot is let go',
            async () => {
              assert.equal(await missing(), undefined);
              await m.sale('One more', [[paint, '1']], companyDay(5));
              assert.deepEqual(await missing(), {
                need: '1',
                usable: '5',
                coming: '7',
              });
              await holds.release();
              assert.equal(await missing(), undefined);
            },
          );

          /** One piece leaves on the slip of a job at this place. */
          const taken = async (
            name: string,
            item: string,
            place: string,
            trackingNumber?: string,
          ) => {
            const { recordId } = await w.world.create(
              JOB,
              { name },
              { location: place },
            );
            const line = await w.world.create(
              `${JOB}_lines`,
              { line_number: '1', description: 'Part', needed: '1' },
              { parent: recordId, product: item },
            );
            await w.move(JOB, recordId, 'open');
            const slip = w.succeeded(
              await w.press(STOCK.takeOperationId, {
                recordId,
                quantities: [
                  {
                    lineId: line.recordId,
                    quantity: '1',
                    ...(trackingNumber && { trackingNumber }),
                  },
                ],
              }),
            );
            return w.confirmTake(slip.recordId);
          };
          await t.test(
            'held paint leaves by no slip, the other lot does',
            async () => {
              await holds.hold({ item: paint, lot: 'L-1' });
              await assert.rejects(taken('Wall', paint, w.main, 'L-1'), HELD);
              await taken('Fence', paint, w.main, 'L-2');
              const { rows } = await pool.query<{ lot: string; left: string }>(
                `SELECT ${moved('tracking_number')} AS lot, trim_scale(sum(${moved('quantity_delta')}))::text AS left
                 FROM ${movements.name} WHERE ${moved('item_id')}::text=$1 GROUP BY 1 ORDER BY 1`,
                [paint],
              );
              assert.deepEqual(
                rows.map(({ lot, left }) => [lot, left]),
                [
                  ['L-1', '5'],
                  ['L-2', '4'],
                ],
              );
            },
          );

          await t.test(
            'a place of the company has a link “Parent” to its cost places: a held yard holds the bin in it all the same',
            async () => {
              await holds.release();
              const yard = await w.place('YARD');
              const costs = await w.made('custom_cost_places', {
                name: 'Hall 2',
              });
              const bin = w.succeeded(
                await w.world.invoke('location_create', {
                  recordId: randomUUID(),
                  values: {
                    [field('location_code')]: 'BIN',
                    [field('location_name')]: 'BIN',
                    [field('location_type')]: `${ns}option.warehouse`,
                  },
                  relations: {
                    [relation('location_parent')]: yard,
                    [relation('custom_location_parent')]: costs,
                  },
                }),
              ).recordId;
              const sand = await w.item('SAND', {
                lead_time_days: '7',
                preferred_supplier_id: w.supplier,
              });
              await delivered('Sand', sand, bin, [null]);
              await m.sale('Five', [[sand, '5']], companyDay(5));
              assert.equal(await missing(sand), undefined);
              await holds.hold({ place: yard });
              assert.deepEqual(
                await missing(sand),
                { need: '5', usable: '0', coming: '0' },
                'what lies in a bin of the held yard was counted as free',
              );
              await assert.rejects(taken('Path', sand, bin), HELD);
              await holds.release();
              await taken('Path', sand, bin);
            },
          );
        } finally {
          await app.close();
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
