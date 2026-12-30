// postgres-suite: postgres-809 (estimate 220 s)
/**
 * DEMAND-1 on PostgreSQL, was it right: 10 a week were expected for four weeks,
 * and 12, 8, 15 and 14 were really ordered: wrong by 13 / 4 = 3.25 a week. Goods
 * take two weeks, and in two weeks in a row 5 + 4 = 9 more came: the spare amount
 * a person may take.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import { expectedSourceIds } from '../../packages/canonical-model/src/expected-source.js';
import {
  timeAfter,
  timeOf,
} from '../../packages/canonical-model/src/expected-need.js';
import { buyingOrders } from '../../packages/postgres-provider/src/buying-orders.js';
import { spareEngine } from '../../packages/postgres-provider/src/expected-misses.js';
import { keptRequestOf } from '../../packages/postgres-provider/src/expected-read.js';
import { TickRefusal } from '../../packages/runtime/src/tick-engine.js';
import { COMPANY } from '../agent/agent-world.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { beforeEnough, ENOUGH, itemField } from '../helpers/enough.js';
import {
  NEEDED_ON,
  oneFieldHidden,
  OUTLOOK,
  SALE,
  withExpected,
} from '../helpers/expected.js';
import { PLANNING_DAYS } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  changed,
  companyDay,
  entity,
  ns,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { readyList } from '../helpers/source-lists.js';
import { pageText } from '../helpers/visible-text.js';

const ids = expectedSourceIds(entity(OUTLOOK));
const design = () =>
  [ids.judged, ids.misses].reduce(
    (now, source) => changed(now, readyList(source)(now)),
    withExpected([ENOUGH, PLANNING_DAYS].reduce<Json>(changed, beforeEnough())),
  );

test(
  'DEMAND-1: whether the expected numbers were right',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'expected-need-judged',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          design(),
          undefined,
          'expected-need-judged',
          connection,
          pool,
        );
        try {
          const m = madeSteps(w);
          const misses = buyingPages(w, pool, 'misses');
          const week = (n: number) =>
            timeAfter(timeOf(companyDay(0), 'week'), 'week', n);
          const vase = await w.item('VASE', { lead_time_days: '14' });
          const bowl = await w.item('BOWL', { lead_time_days: '14' });
          /** As the page writes a day. */
          const shown = (day: string) =>
            new Date(day).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
              timeZone: 'UTC',
            });
          /** What was written of a number was written so many days ago. */
          const writtenAgo = async (
            id: string,
            days: number,
            press = false,
          ) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                'SET LOCAL session_replication_role = replica',
              );
              const { rowCount } = await client.query(
                `UPDATE platform.trust_business_change_documents
                    SET recorded_at = recorded_at - make_interval(days => $2)
                        ${press ? ', request_id = $3::uuid' : ''}
                  WHERE record_id = $1`,
                [id, days, ...(press ? [keptRequestOf(id)] : [])],
              );
              assert.ok(rowCount);
              await client.query('COMMIT');
            } finally {
              client.release();
            }
          };
          const expects = async (
            what: string,
            from: number,
            until: number,
            maybe: string,
            more: Readonly<Record<string, string>> = {},
          ) =>
            (
              await w.world.create(
                OUTLOOK,
                {
                  name: `From ${week(from)}`,
                  from: week(from),
                  up_to: week(until),
                  maybe,
                  ...more,
                },
                { what },
              )
            ).recordId;
          await writtenAgo(
            await expects(vase, -4, -1, '10', {
              how: 'Average of the last year',
            }),
            60,
            true,
          );
          // Kept today for a week that is over: it judges nothing.
          await expects(vase, -2, -2, '100');
          await writtenAgo(await expects(bowl, -2, -1, '3'), 60);
          for (const [index, sold] of ['12', '8', '15', '14'].entries()) {
            const sale = await m.sale(
              `Week ${String(index)}`,
              [[vase, sold]],
              week(index - 4),
            );
            // Finished ones came as well.
            if (index % 2) await w.move('custom_client_orders', sale, 'close');
          }

          await t.test(
            'each number against what came, and by whom',
            async () => {
              const url = new URL('/', w.origin);
              url.searchParams.set(
                'surface',
                `${ns}surface.custom_was_it_right_list`,
              );
              url.searchParams.set(
                `${ns}parameter.${OUTLOOK}_list_legal_entity_scope`,
                COMPANY,
              );
              const response = await fetch(url, {
                headers: { cookie: 'northstar-demo-actor=manager' },
              });
              const text = pageText(await response.text());
              assert.equal(response.status, 200, text.slice(-600));
              assert.match(text, /6 matching records/u, text.slice(0, 1500));
              for (const [index, came, miss] of [
                [0, '12', '2'],
                [1, '8', '-2'],
                [2, '15', '5'],
                [3, '14', '4'],
              ] as const)
                assert.match(
                  text,
                  new RegExp(
                    `Sample VASE ${shown(week(index - 4))} 10 EA ${came} EA ${miss} EA Worked out Average`,
                    'u',
                  ),
                );
              assert.match(text, /3 EA 0 EA -3 EA A person/u);
              assert.doesNotMatch(text, /100 EA/u);
            },
          );

          await t.test(
            'the button tells nothing to who may not see what was ordered',
            async () => {
              const own = new pg.Pool({
                ...connection,
                max: 2,
                user: 'north_star_runtime',
              });
              try {
                const engine = spareEngine(
                  own,
                  w.runtime.queryGateway as never,
                  undefined as never,
                  undefined as never,
                );
                // The button on another list than its own, whose page stays open.
                const starts = () =>
                  w.runtime.entry.run(w.manager, async (view) =>
                    (
                      await engine.ticked!.starts!(
                        { view, company: COMPANY } as never,
                        [{ recordId: vase }] as never,
                      )
                    ).get(vase),
                  );
                assert.match(
                  JSON.stringify(await starts()),
                  /Most short: 9 EA/u,
                );
                // What must be ordered asks the same, whoever reads it.
                const orders = buyingOrders(
                  own,
                  w.runtime.queryGateway,
                  undefined as never,
                  undefined as never,
                );
                const enough = () =>
                  w.runtime.entry.run(w.manager, (view) =>
                    orders.enough(view as never, COMPANY),
                  );
                assert.notEqual(await enough(), 'withheld');
                for (const hidden of [
                  `${ns}field.${SALE}_lines_sold`,
                  NEEDED_ON,
                ]) {
                  const told = await oneFieldHidden(
                    w.runtime.queryGateway,
                    hidden,
                    starts,
                  );
                  assert.ok(
                    told instanceof TickRefusal,
                    `it is told to who may not see ${hidden}`,
                  );
                  assert.match(told.message, /You may not read all of/u);
                  assert.equal(
                    await oneFieldHidden(
                      w.runtime.queryGateway,
                      hidden,
                      enough,
                    ),
                    'withheld',
                  );
                }
              } finally {
                await own.end();
              }
            },
          );

          await t.test(
            'how far off, and the spare amount to take',
            async () => {
              const page = await misses.open();
              assert.equal(page.status, 200, page.text.slice(-600));
              const row = misses.row(page, 'VASE');
              assert.deepEqual(
                [
                  row.Weeks,
                  row['Wrong by'],
                  row['Most short'],
                  row['Spare now'],
                ],
                ['4', '3.25 EA', '9 EA', '0 EA'],
                JSON.stringify(row),
              );
              assert.match(
                misses.row(page, 'BOWL').Remarks!,
                /Only 2 of its weeks are over with a number: 4 are needed/u,
              );
              assert.equal(misses.box(page, bowl), false);
              const asked = await misses.ask(page, [vase]);
              assert.equal(asked.fields[`spare_${vase}`], '9', asked.text);
              const review = await misses.read(asked);
              assert.match(review.text, /VASE 4 weeks 9 0 9 EA/u, review.text);
              const done = await misses.confirm(review);
              assert.match(done.text, /Done: 1 row/u, done.text.slice(-600));
              assert.match(
                (await misses.confirm(review)).text,
                /Nothing was done again/u,
              );
              const items = w.table(entity('item'));
              const { rows } = await pool.query<{ spare: string }>(
                `SELECT trim_scale(${items.column(itemField('always_there'))})::text AS spare
                 FROM ${items.name} WHERE record_id = $1`,
                [vase],
              );
              assert.equal(rows[0]!.spare, '9');
              assert.match(
                misses.row(await misses.open(), 'VASE').Remarks!,
                /The spare amount is just that/u,
              );
            },
          );

          await t.test(
            'without one list, each in turn, no other figure',
            async () => {
              const { asked } = await oneListAway({
                admin: pool,
                gateway: w.runtime.queryGateway,
                run: (work) =>
                  w.runtime.entry.run(w.manager, (view) => work(view as never)),
                company: COMPANY,
              });
              assert.ok(asked.includes(ids.judged));
              assert.ok(asked.includes(ids.misses));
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
