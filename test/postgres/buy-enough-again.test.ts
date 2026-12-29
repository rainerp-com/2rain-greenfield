// postgres-suite: postgres-851 (estimate 230 s)
/**
 * BUY-ENOUGH-1 on PostgreSQL: nothing is bought twice. An order the list made
 * counts as there for each of its items; what is being made counts on the list
 * of what to order as in the plan; and only what was really used is use. Worked
 * out by hand: 21 used in 7 days + 5 spare - 8 there = 18, so 20.
 */
import assert from 'node:assert/strict';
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
import { waitingSteps } from '../helpers/waiting-stock-steps.js';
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
          const { books } = await partForRecordBooks(w, pool);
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
              `SELECT record_id::text AS id FROM ${orders.name} WHERE ${orders.column(field(`${ORDER}_name`))} LIKE $1 AND archived_at IS NULL`,
              [`Supplier A ${companyDay()}%`],
            );
            return { text: review.text, ids: rows.map(({ id }) => id) };
          };
          /** What this list ordered is gone, so that the next step starts afresh. */
          const tidy = async () => {
            const orders = w.table(entity(ORDER));
            await pool.query(
              `UPDATE ${orders.name} SET archived_at = now() WHERE ${orders.column(field(`${ORDER}_name`))} LIKE $1`,
              [`Supplier A ${companyDay()}%`],
            );
          };

          await t.test(
            'a slower item of one supplier never makes the list order the other again',
            async () => {
              assert.deepEqual(
                [(await both('CLAY')).order, (await both('GLAZE')).order],
                ['20 EA', '90 EA'],
              );
              try {
                const { text, ids } = await orderAll([clay, glaze]);
                for (const id of ids) await w.move(ORDER, id, 'open');
                for (const sku of ['CLAY', 'GLAZE']) {
                  const { order, missing } = await both(sku);
                  assert.deepEqual([order, missing], ['0 EA', '0 EA'], sku);
                }
                // Said before the yes: two drafts, each with its own day.
                assert.match(text, /a draft for each day goods can be here/u);
                for (const day of [7, 30])
                  assert.ok(text.includes(`expected on ${companyDay(day)}`));
                assert.equal(ids.length, 2);
                for (const [item, day] of [
                  [clay, 7],
                  [glaze, 30],
                ] as const)
                  assert.equal(
                    (await p.stored(item)).at(-1)!.expected,
                    companyDay(day),
                  );
              } finally {
                await tidy();
              }
              assert.equal((await both('CLAY')).order, '20 EA');
            },
          );

          await t.test(
            'a day a person types is the day of all: one draft',
            async () => {
              try {
                const { text, ids } = await orderAll([clay, glaze], {
                  expected: companyDay(6),
                });
                assert.equal(ids.length, 1);
                assert.doesNotMatch(text, /for each day goods/u);
                assert.equal(
                  (await p.stored(glaze)).at(-1)!.expected,
                  companyDay(6),
                );
              } finally {
                await tidy();
              }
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
            'what is missing without a day is made once, and bought once',
            async () => {
              // 21 used in 7 days + 5 spare, 30 wanted without a day and 40 on
              // day 40; 26 there: 9 now and 40 later.
              const nail = await w.item('NAIL');
              for (const [sku, more] of [
                ['CRATE', { lead_time_days: '7' }],
                ['SLIP', bought('7')],
              ] as const) {
                const item = await w.item(sku, more);
                await s.set(item, { always_there: '5' });
                await s.used(item, '116', '90');
                if (sku === 'CRATE')
                  await m.partsList('Crate parts', item, [[nail, '2']], {
                    usual_one: true,
                  });
                await m.sale(`${sku} some day`, [[item, '30']]);
                await m.sale(
                  `${sku} on day 40`,
                  [[item, '40']],
                  companyDay(40),
                );
                const first = await both(sku);
                assert.deepEqual(
                  [first.order, first.missing],
                  ['49 EA', '49 EA'],
                );
                let said = () => {};
                try {
                  if (sku === 'SLIP') {
                    const { ids } = await orderAll([item]);
                    for (const id of ids) await w.move(ORDER, id, 'open');
                  } else {
                    const start = await plan.ask(await plan.open(), [item]);
                    const review = await plan.read(start, { madeAt: w.main });
                    const done = await plan.confirm(review);
                    assert.match(done.text, /Done: /u);
                    const job = (await m.jobs(pool)).find(
                      ({ makes }) => makes === item,
                    )!;
                    assert.deepEqual(
                      [job.many, job.due],
                      ['49', companyDay(7)],
                    );
                    // Counted while it is a draft, and once it is opened.
                    assert.equal((await both(sku)).order, '0 EA');
                    await w.move(JOB, String(job.id), 'open');
                    // Said before the yes, and why.
                    said = () => {
                      assert.deepEqual(
                        [job.many, job.due],
                        ['49', companyDay(7)],
                      );
                      for (const { text } of [start, review])
                        assert.ok(
                          text.includes(
                            `9 EA of it has no day, so all of it is due on ${companyDay(7)}, the first day it can be ready.`,
                          ),
                          text.slice(-900),
                        );
                    };
                  }
                  const after = await both(sku);
                  assert.deepEqual(
                    [after.order, after.missing],
                    ['0 EA', '0 EA'],
                    `${sku}: ${after.how!}`,
                  );
                  said();
                } finally {
                  await tidy();
                }
              }
            },
          );

          await t.test(
            'a minimum of a made item gives one number on both lists',
            async () => {
              const jar = await w.item('JAR', { lead_time_days: '7' });
              const cork = await w.item('CORK');
              await s.set(jar, { always_there: '5' });
              await m.stock(jar, '5');
              await m.partsList('Jar parts', jar, [[cork, '2']], {
                usual_one: true,
              });
              // Its spare is there, its minimum is not.
              const items = w.table(entity('item'));
              await pool.query(
                `UPDATE ${items.name} SET ${items.column(field('item_reorder_point'))} = 50 WHERE record_id = $1`,
                [jar],
              );
              for (const [sku, number] of [
                ['JAR', '45 EA'],
                ['CORK', '90 EA'],
              ] as const) {
                const { order, missing } = await both(sku);
                assert.deepEqual([order, missing], [number, number], sku);
              }
              assert.match(
                (await both('JAR')).how!,
                /Up to its minimum or level: 45 EA\./u,
              );
            },
          );

          await t.test(
            'what came back, a voided shipment, a move and a count are no use',
            async () => {
              await s.used(wax, '138', '90');
              await books.enable(s.stock.returnOperationId);
              // Thirty more are taken, and put back.
              const slip = await s.take(wax, '30');
              await waitingSteps(w).putBack(slip);
              // A company that keeps stock in its books cannot move or count by hand
              // yet, and has no built-in order here to ship. So these stand as the
              // posting service writes them, beside the 90 really taken: seven
              // moved, four fewer counted, and twelve shipped and voided, which is
              // posted as a shipment with the other sign.
              const { name } = s.movements;
              const beside = await s.again(
                name,
                `${s.moved('item_id')}::text = '${wax}' AND ${s.moved('quantity_delta')} = -90`,
                `(VALUES ('transfer', -7), ('transfer', 7), ('count', -4),
                         ('shipment', -12), ('shipment', 12)) AS more(role, delta)`,
                `jsonb_build_object('record_id', gen_random_uuid(),
                   '${s.moved('quantity_delta')}', more.delta,
                   '${s.moved('posting_role')}', '${ns}option.inventory_posting_role_' || more.role,
                   '${s.moved('source_id')}', gen_random_uuid(),
                   '${s.moved('source_line')}', gen_random_uuid())`,
              );
              assert.equal(beside, 5);
              const { rows: roles } = await pool.query<{ role: string }>(
                `SELECT DISTINCT split_part(${s.moved('posting_role')}::text, 'posting_role_', 2) AS role
                   FROM ${name} WHERE ${s.moved('item_id')}::text = $1 ORDER BY 1`,
                [wax],
              );
              assert.deepEqual(
                roles.map(({ role }) => role),
                ['count', 'issue', 'receive', 'return', 'shipment', 'transfer'],
              );
              // All of it before today, for today is not counted.
              await s.ago(
                wax,
                5,
                `${s.moved('effective_at')} > now() - interval '1 day'`,
              );
              // 120 taken less 30 put back: 90 in 30 days, 3 a day.
              await s.set(wax, { always_there: '100' });
              assert.match(
                (await both('WAX')).how!,
                /90 EA left stock in the 30 days up to \S+, 3 EA a day/u,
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
              assert.match(review.text, /Expected on/u);
              for (const day of [7, 30])
                assert.ok(review.text.includes(companyDay(day)));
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
