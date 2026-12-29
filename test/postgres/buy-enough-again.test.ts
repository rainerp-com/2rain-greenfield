// postgres-suite: postgres-851 (estimate 230 s)
/**
 * BUY-ENOUGH-1 on PostgreSQL: nothing is bought twice. An order the list made
 * counts as there for each of its items; what is being made counts on the list
 * of what to order as in the plan; and only what was really used is use. Worked
 * out by hand: 21 used in 7 days + 5 spare - 8 there = 18, so 20.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { buyingOrders } from '../../packages/postgres-provider/src/buying-orders.js';
import { COMPANY } from '../agent/agent-world.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { ENOUGH, withEnough } from '../helpers/enough.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import { DUE } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import {
  changed,
  companyDay,
  entity,
  field,
  JOB,
  ns,
  ORDER,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'BUY-ENOUGH-1: nothing is bought twice',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'buy-enough-again',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          changed(withEnough(), {
            kind: 'addField',
            entity: entity(`${ORDER}_lines`),
            field: { label: 'Due on', type: 'date' },
          }),
          undefined,
          'buy-enough-again',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
          const p = buyingPages(w, pool);
          const plan = buyingPages(w, pool, 'plan');
          const m = madeSteps(w);
          const s = enoughSteps(w, pool, m);
          const bought = (days: string) => ({
            lead_time_days: days,
            preferred_supplier_id: w.supplier,
          });
          const clay = await w.item('CLAY', bought('7'));
          const glaze = await w.item('GLAZE', bought('30'));
          const tile = await w.item('TILE', bought('7'));
          const sand = await w.item('SAND', bought('7'));
          const wax = await w.item('WAX', bought('7'));
          for (const item of [clay, glaze, tile, wax])
            await s.set(item, { sold_by: '10', always_there: '5' });
          await s.used(clay, '98', '90');
          await s.used(glaze, '98', '90');
          await s.used(tile, '98', '90');
          await m.partsList('Tile parts', tile, [[sand, '2']], {
            usual_one: true,
          });
          /** What both lists say is missing and how; '0' where it is on none. */
          const both = async (sku: string) => {
            const [order, made] = [await p.open(), await plan.open()];
            assert.equal(order.status, 200, order.text.slice(-600));
            const row = order.html.includes(`${sku} · `)
              ? p.row(order, sku)
              : undefined;
            const planned = made.html.includes(`${sku} · `)
              ? plan.row(made, sku)
              : undefined;
            // All but its last line, which says what is sold or made at once.
            const how = (text = '') => text.split(' EA needed')[0];
            if (row && planned)
              assert.equal(
                how(row['How it came about']),
                how(planned['How it came about']),
              );
            return {
              order: row?.['To order'] ?? '0 EA',
              missing: planned?.Missing ?? '0 EA',
              how: row?.['How it came about'] ?? planned?.['How it came about'],
            };
          };
          /** Ticks, reads and confirms, and sends every order it made. */
          const orderAll = async (
            items: readonly string[],
            typed: Readonly<Record<string, string>> = {},
          ) => {
            const review = await p.read(await p.ask(await p.open(), items), {
              ...Object.fromEntries(
                items.flatMap((item) => [
                  [`price_${item}`, '1'],
                  [`currency_${item}`, 'CAD'],
                ]),
              ),
              place: w.main,
              ...typed,
            });
            assert.equal(review.status, 200, review.text.slice(-800));
            const done = await p.confirm(review);
            assert.match(done.text, /Done: /u);
            const orders = w.table(entity(ORDER));
            const { rows } = await pool.query<{ id: string }>(
              `SELECT record_id::text AS id FROM ${orders.name} WHERE ${orders.column(field(`${ORDER}_name`))} LIKE $1`,
              [`Supplier A ${companyDay()}%`],
            );
            return { text: review.text, ids: rows.map(({ id }) => id) };
          };
          const close = async (ids: readonly string[]) => {
            for (const id of ids) await w.move(ORDER, id, 'close');
          };

          await t.test(
            'a slower item of one supplier never makes the list order the other again',
            async () => {
              assert.deepEqual(
                [(await both('CLAY')).order, (await both('GLAZE')).order],
                ['20 EA', '90 EA'],
              );
              const { text, ids } = await orderAll([clay, glaze]);
              // Said before the yes: two drafts, each with its own day.
              assert.match(text, /a draft for each day goods can be here/u);
              for (const day of [7, 30])
                assert.ok(text.includes(`expected on ${companyDay(day)}`));
              assert.equal(ids.length, 2);
              assert.deepEqual(
                (await p.stored(clay)).at(-1)!.expected,
                companyDay(7),
              );
              assert.deepEqual(
                (await p.stored(glaze)).at(-1)!.expected,
                companyDay(30),
              );
              for (const id of ids) await w.move(ORDER, id, 'open');
              for (const sku of ['CLAY', 'GLAZE']) {
                const { order, missing } = await both(sku);
                assert.deepEqual([order, missing], ['0 EA', '0 EA'], sku);
              }
              await close(ids);
              assert.equal((await both('CLAY')).order, '20 EA');
            },
          );

          await t.test(
            'a day a person types is the day of all: one draft',
            async () => {
              const { text } = await orderAll([clay, glaze], {
                expected: companyDay(6),
              }).then(async (made) => {
                const now = made.ids;
                // The two of the step before are closed.
                assert.equal(now.length, 3);
                return made;
              });
              assert.doesNotMatch(text, /for each day goods/u);
              assert.deepEqual(
                (await p.stored(glaze))
                  .filter(({ name }) => name === `Supplier A ${companyDay()}`)
                  .map(({ expected }) => expected),
                [companyDay(6)],
              );
              const orders = w.table(entity(ORDER));
              await pool.query(
                `UPDATE ${orders.name} SET archived_at = now() WHERE ${orders.column(field(`${ORDER}_name`))} LIKE $1`,
                [`Supplier A ${companyDay()}%`],
              );
            },
          );

          await t.test(
            'what is being made counts on both lists, and both say one number',
            async () => {
              assert.deepEqual(
                [(await both('TILE')).order, (await both('TILE')).missing],
                ['20 EA', '18 EA'],
              );
              const { recordId } = await w.world.create(
                JOB,
                { name: 'Tiles A', how_many: '10', ready_by: companyDay(5) },
                { location: w.main, makes: tile },
              );
              await w.move(JOB, recordId, 'open');
              const part = await both('TILE');
              assert.deepEqual([part.order, part.missing], ['10 EA', '8 EA']);
              assert.ok(
                part.how!.includes(
                  `On the way by ${companyDay(7)}: 10 EA, of it 10 EA being made on “Tiles A”.`,
                ),
                part.how,
              );
              // Its parts, and those of what is still to be made: 20 + 20.
              const parts = await both('SAND');
              assert.deepEqual(
                [parts.order, parts.missing],
                ['40 EA', '40 EA'],
              );
              // Ready on day 9 it comes too late, as an order would.
              await s.setDay(JOB, recordId, DUE, 9);
              const late = await both('TILE');
              assert.deepEqual([late.order, late.missing], ['20 EA', '18 EA']);
              assert.match(
                late.how!,
                /too late to count: 10 EA on \S+, being made on “Tiles A”\./u,
              );
              // Twenty on one job, in time: nothing is missing on either list.
              await s.setDay(JOB, recordId, DUE, 5);
              const jobs = w.table(entity(JOB));
              await pool.query(
                `UPDATE ${jobs.name} SET ${jobs.column(field(`${JOB}_how_many`))} = 20 WHERE record_id = $1`,
                [recordId],
              );
              const enough = await both('TILE');
              assert.deepEqual(
                [enough.order, enough.missing],
                ['0 EA', '0 EA'],
              );
              assert.match(enough.how!, /20 EA being made on “Tiles A”/u);
              // A draft is no job yet, and covers it all the same.
              await pool.query(
                `UPDATE ${jobs.name} SET ${jobs.column(field(`${JOB}_how_many`))} = 10 WHERE record_id = $1`,
                [recordId],
              );
              const draft = await w.world.create(
                JOB,
                { name: 'Tiles B', how_many: '10' },
                { location: w.main, makes: tile },
              );
              const drafted = await both('TILE');
              assert.deepEqual(
                [drafted.order, drafted.missing],
                ['0 EA', '0 EA'],
              );
              assert.match(drafted.how!, /on the draft “Tiles B”/u);
              // Its minimum is covered by what is being made as well.
              await pool.query(
                `UPDATE ${w.table(entity('item')).name} SET ${w.table(entity('item')).column(field('item_reorder_point'))} = 15 WHERE record_id = $1`,
                [tile],
              );
              const row = p.row(await p.open(), 'TILE');
              assert.deepEqual(
                [row['To order'], row['Will be there']],
                ['0 EA', '28 EA'],
              );
              for (const id of [recordId, draft.recordId])
                await pool.query(
                  `UPDATE ${jobs.name} SET archived_at = now() WHERE record_id = $1`,
                  [id],
                );
            },
          );

          await t.test(
            'what came back, a voided shipment, a move and a count are no use',
            async () => {
              const { slip } = await s.used(wax, '108', '90');
              const before = (await both('WAX')).how!;
              assert.match(before, /90 EA left stock in the 30 days/u);
              // Thirty of the ninety are put back.
              const [line] = await w.linesOf(`${JOB}_lines_stock_slip`, slip);
              const back = w.succeeded(
                await w.press(s.stock.putBackOperationId, {
                  recordId: slip,
                  quantities: [{ lineId: line!, quantity: '30' }],
                }),
              );
              await w.posted(s.stock.returnOperationId, back.recordId);
              const at = new Date().toISOString();
              const second = await w.place('SECOND');
              const document = async (
                type: string,
                quantity: string,
                places: Record<string, string>,
              ) => {
                const id = randomUUID();
                await w.world.create(
                  'inventory_transaction',
                  {
                    actor_id: 'fixture',
                    effective_at: at,
                    recorded_at: at,
                    reason_code: 'SCRAP',
                    reason_narrative: 'Fell off the shelf',
                    source_id: id,
                    source_type: 'inventoryTransaction',
                    state: `${ns}option.inventory_transaction_state_draft`,
                    type: `${ns}option.inventory_transaction_type_${type}`,
                  },
                  {},
                  id,
                );
                await w.world.create(
                  'inventory_transaction_line',
                  {
                    item_id: wax,
                    line_number: '1',
                    quantity,
                    unit_id: 'EA',
                    ...places,
                  },
                  { transaction: id },
                );
                await w.posted(`${ns}operation.inventory_transaction_post`, id);
              };
              await document('transfer', '7', {
                from_location_id: w.main,
                to_location_id: second,
              });
              // Counted: four fewer than there should be.
              const count = randomUUID();
              await w.world.create(
                'stock_count',
                {
                  kind: `${ns}option.stock_count_kind_initial`,
                  state: `${ns}option.stock_count_state_draft`,
                  location_id: second,
                  counted_at: at,
                  reason_code: 'PHYSICAL_COUNT',
                  reason_narrative: 'Monthly count',
                  count_type: `${ns}option.stock_count_count_type_opening`,
                  counting_mode: `${ns}option.stock_count_counting_mode_open`,
                },
                {},
                count,
              );
              await w.world.create(
                'stock_count_line',
                {
                  line_number: '1',
                  item_id: wax,
                  unit_id: 'EA',
                  physical_quantity: '3',
                  expected_quantity: '0',
                  counted_quantity: '0',
                  variance_quantity: '0',
                },
                { session: count },
              );
              for (const [index, step] of ['start', 'review'].entries())
                w.succeeded(
                  await w.world.invoke(`stock_count_${step}`, {
                    recordId: count,
                    expectedRevision: index + 1,
                  }),
                );
              await w.posted(`${ns}operation.stock_count_post`, count);
              // Shipped and voided: a correction of a shipment is posted as one
              // with the other sign. Both stand as the posting service writes
              // them, beside a real one of this item.
              const { name } = s.movements;
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  'SET LOCAL session_replication_role = replica',
                );
                const { rowCount } = await client.query(
                  `INSERT INTO ${name}
                     SELECT (jsonb_populate_record(NULL::${name}, to_jsonb(one) || jsonb_build_object(
                              'record_id', gen_random_uuid(),
                              $2::text, sign.delta, $3::text, $4::text,
                              $5::text, gen_random_uuid(), $6::text, gen_random_uuid()))).*
                       FROM (SELECT * FROM ${name} WHERE ${s.moved('item_id')}::text = $1 AND ${s.moved('quantity_delta')} = -90) one,
                            (VALUES (-12), (12)) sign(delta)`,
                  [
                    wax,
                    s.moved('quantity_delta'),
                    s.moved('posting_role'),
                    `${ns}option.inventory_posting_role_shipment`,
                    s.moved('source_id'),
                    s.moved('source_line'),
                  ],
                );
                assert.equal(rowCount, 2);
                await client.query('COMMIT');
              } finally {
                client.release();
              }
              const { rows: roles } = await pool.query<{ role: string }>(
                `SELECT DISTINCT split_part(${s.moved('posting_role')}::text, 'posting_role_', 2) AS role
                   FROM ${name} WHERE ${s.moved('item_id')}::text = $1 ORDER BY 1`,
                [wax],
              );
              assert.deepEqual(
                roles.map(({ role }) => role),
                ['count', 'issue', 'receipt', 'return', 'shipment', 'transfer'],
              );
              // All of it before today, for today is not counted.
              await s.ago(
                wax,
                5,
                `${s.moved('effective_at')} > now() - interval '1 day'`,
              );
              // 90 taken less 30 put back: 60 in 30 days, 2 a day.
              await s.set(wax, { always_there: '100' });
              assert.match(
                (await both('WAX')).how!,
                /60 EA left stock in the 30 days up to \S+, 2 EA a day/u,
              );
            },
          );

          const right = async (local: string, on: boolean) => {
            const { rowCount } = await pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
                WHERE permission_id=$1 AND revoked_at IS ${on ? 'NOT NULL' : 'NULL'}`,
              [`${ns}permission.${local}`],
            );
            assert.ok(rowCount, `nobody holds ${local}`);
          };
          for (const local of ['inventory_movement_read', `${JOB}_read`])
            await t.test(
              `a person without ${local} is told it is withheld, and no number`,
              async () => {
                await right(local, false);
                try {
                  for (const list of [p, plan]) {
                    const page = await list.open();
                    assert.notEqual(page.status, 200, page.text.slice(0, 300));
                    assert.doesNotMatch(
                      page.text,
                      /CLAY|EA left stock|To order/u,
                    );
                  }
                  if (local === 'inventory_movement_read') {
                    // The list refuses by itself; what it reads does too.
                    const { queryGateway } = w.runtime;
                    assert.equal(
                      await w.runtime.entry.run(w.manager, (view) =>
                        buyingOrders(
                          pool,
                          queryGateway,
                          undefined as never,
                          undefined as never,
                        ).enough(view, COMPANY),
                      ),
                      'withheld',
                    );
                  }
                } finally {
                  await right(local, true);
                }
                assert.equal((await both('CLAY')).order, '20 EA');
              },
            );

          await t.test(
            'where the day stands on the lines, one draft holds a day for each',
            async () => {
              await w.publish({
                ...ENOUGH,
                expected: field(`${ORDER}_lines_due_on`),
              });
              const review = await p.read(
                await p.ask(await p.open(), [clay, glaze]),
                {
                  [`price_${clay}`]: '1',
                  [`currency_${clay}`]: 'CAD',
                  [`price_${glaze}`]: '1',
                  [`currency_${glaze}`]: 'CAD',
                  place: w.main,
                },
              );
              assert.equal(review.status, 200, review.text.slice(-800));
              assert.match(review.text, /Expected on/u);
              for (const day of [7, 30])
                assert.ok(review.text.includes(companyDay(day)));
              assert.match((await p.confirm(review)).text, /Done: /u);
              const orders = w.table(entity(ORDER));
              const { rows } = await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM ${orders.name}
                  WHERE ${orders.column(field(`${ORDER}_name`))} = $1 AND archived_at IS NULL`,
                [`Supplier A ${companyDay()}`],
              );
              assert.equal(rows.length, 1);
              await w.move(ORDER, rows[0]!.id, 'open');
              for (const sku of ['CLAY', 'GLAZE'])
                assert.equal((await both(sku)).order, '0 EA', sku);
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
