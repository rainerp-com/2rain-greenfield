// postgres-suite: postgres-814 (estimate 240 s)
/**
 * DEMAND-1 on PostgreSQL, through the pages, on record types no code names: ten
 * a week from a list the company made, kept by its button; 25 on hand, 10 that
 * arrive in week 2, 14 really ordered for week 2, three weeks to arrive: 9 short
 * in week 4. Worked out by hand in the packet's record.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { expectedSourceIds } from '../../packages/canonical-model/src/expected-source.js';
import {
  timeAfter,
  timeOf,
} from '../../packages/canonical-model/src/expected-need.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import {
  EXPECTED,
  FIRINGS,
  OUTLOOK,
  outlook,
  withExpected,
} from '../helpers/expected.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import { MANAGER } from '../helpers/line-stock-world.js';
import { SALE } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import {
  changed,
  companyDay,
  entity,
  ns,
  relation,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { readyList } from '../helpers/source-lists.js';
import { holdsBy } from '../helpers/stock-hold-world.js';
import { pageText } from '../helpers/visible-text.js';

const ids = expectedSourceIds(entity(OUTLOOK));
/** Everything, and both lists of what is likely to come. */
const design = () =>
  [ids.things, ids.times].reduce(
    (now, source) => changed(now, readyList(source)(now)),
    withExpected(),
  );

test(
  'DEMAND-1: what is likely to come counts in the plan, once',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'expected-need',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          design(),
          undefined,
          'expected-need',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
          const p = buyingPages(w, pool);
          const plan = buyingPages(w, pool, 'plan');
          const likely = buyingPages(w, pool, 'expected');
          const m = madeSteps(w);
          const { expectedOn } = enoughSteps(w, pool, m);
          const today = companyDay(0);
          const week = (n: number) =>
            timeAfter(timeOf(today, 'week'), 'week', n - 1);
          const frame = await w.item('FRAME', { lead_time_days: '21' });
          const rod = await w.item('ROD', { lead_time_days: '0' });
          const fresh = await w.item('FRESH', { lead_time_days: '7' });
          await m.partsList('Frame parts', frame, [[rod, '3']], {
            usual_one: true,
          });
          await m.stock(frame, '25');
          await m.stock(rod, '20');
          const coming = await w.order('Ten frames', [
            { item: frame, quantity: '10' },
          ]);
          await expectedOn(
            coming.recordId,
            Math.round((Date.parse(week(2)) - Date.parse(today)) / 86_400_000),
          );
          const fired = async (what: string, day: string, many: string) =>
            w.world.create(
              FIRINGS,
              { name: `Fired ${day}`, fired: day, so_many: many },
              { what },
            );
          for (let back = 1; back <= 8; back += 1)
            await fired(frame, week(1 - back), '10');
          for (let back = 1; back <= 3; back += 1)
            await fired(fresh, week(1 - back), '10');
          const numbers = w.table(entity(OUTLOOK));
          const kept = async () =>
            (
              await pool.query<Record<string, string | null>>(
                `SELECT record_id::text AS id, ${numbers.column(outlook('from'))}::text AS day,
                        ${numbers.column(outlook('up_to'))}::text AS until,
                        trim_scale(${numbers.column(outlook('maybe'))})::text AS likely,
                        ${numbers.column(outlook('how'))} AS how
                   FROM ${numbers.name} WHERE archived_at IS NULL ORDER BY day, likely`,
              )
            ).rows;

          await t.test('from orders alone nothing is missing', async () => {
            const page = await likely.open();
            assert.equal(page.status, 200, page.text.slice(-900));
            const row = likely.row(page, 'FRAME');
            assert.equal(row['This week'], '10 EA', JSON.stringify(row));
            assert.equal(row['All 12 weeks'], '120 EA');
            assert.match(
              row.Why!,
              /^Average of the last year\. The least wrong/u,
            );
            const short = likely.row(page, 'FRESH');
            assert.match(short.Remarks!, /^Too little history: 3 whole weeks/u);
            assert.equal(likely.box(page, fresh), false);
            assert.doesNotMatch((await p.open()).text, /FRAME/u);
          });

          let first = '';
          await t.test('a person keeps it, once', async () => {
            const page = await likely.open();
            const asked = await likely.ask(page, [frame]);
            assert.equal(asked.status, 200, asked.text.slice(-900));
            const review = /Average of the last year/u.test(asked.text)
              ? asked
              : await likely.read(asked);
            assert.match(review.text, /1 expected numbers, for each week/u);
            const done = await likely.confirm(review);
            assert.match(done.text, /Done: 1 row/u, done.text.slice(-900));
            assert.match(
              (await likely.confirm(review)).text,
              /Nothing was done again/u,
            );
            const all = await kept();
            assert.deepEqual(
              all.map(({ day, until, likely: many, how }) => [
                day,
                until,
                many,
                how,
              ]),
              [
                [
                  week(1),
                  new Date(Date.parse(week(13)) - 86_400_000)
                    .toISOString()
                    .slice(0, 10),
                  '10',
                  'Average of the last year',
                ],
              ],
            );
            first = all[0]!.id!;
            assert.match(
              likely.row(await likely.open(), 'FRAME').Remarks!,
              /Kept already/u,
            );
          });

          await t.test(
            '9 short in week 4, order now; and 7 rods for them',
            async () => {
              const sale = await m.sale('Fourteen', [[frame, '14']], week(2));
              const page = await plan.open();
              const row = plan.row(page, 'FRAME');
              assert.deepEqual(
                [row.How, row.Missing],
                ['Make', '9 EA'],
                JSON.stringify(row),
              );
              // Three weeks before the Monday it is wanted on.
              assert.ok(
                row['Order or start by']!.startsWith(week(1)),
                row['Order or start by'],
              );
              assert.match(
                row['How it came about']!,
                /10 EA expected \(worked out: Average of the last year\), 14 EA really ordered/u,
              );
              assert.equal(plan.row(page, 'ROD').Missing, '7 EA');
              assert.equal(p.row(await p.open(), 'FRAME')['To order'], '9 EA');
              // Called off, what was expected is back: 40 - 35 = 5.
              await w.move(SALE, sale, 'cancel');
              assert.equal(
                plan.row(await plan.open(), 'FRAME').Missing,
                '5 EA',
              );
            },
          );

          await t.test(
            'what is held covers nothing that is expected: 40 less the 10 on the way, and 5 again once it is let go',
            async () => {
              const holds = await holdsBy(pool, {
                tenant: w.scope[0]!,
                environment: w.scope[1]!,
                principal: await w.runtime.entry.run(
                  MANAGER,
                  async (view) => view.principalId,
                ),
              });
              const missing = async () =>
                plan.row(await plan.open(), 'FRAME').Missing;
              await holds.hold({ place: w.main });
              assert.equal(await missing(), '30 EA');
              await holds.release();
              assert.equal(await missing(), '5 EA');
            },
          );

          await t.test(
            'an order without a day is of the week it was written in, once',
            async () => {
              const { recordId } = await w.world.create(
                SALE,
                { name: 'No day' },
                { customer: w.customer, location: w.main },
              );
              await w.world.create(
                `${SALE}_lines`,
                { line_number: '1', description: 'Goods', sold: '10' },
                { parent: recordId, product: frame },
              );
              await w.move(SALE, recordId, 'open');
              // It eats the ten of this week: still 5.
              assert.equal(
                plan.row(await plan.open(), 'FRAME').Missing,
                '5 EA',
              );
              // Written three weeks ago it is no order of this week: 15.
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query(
                  'SET LOCAL session_replication_role = replica',
                );
                await client.query(
                  `UPDATE platform.trust_business_change_documents
                      SET recorded_at = recorded_at - interval '21 days'
                    WHERE record_type = ANY($1::text[])
                      AND (record_id = $2 OR record_id IN (
                        SELECT record_id::text FROM ${w.table(entity(`${SALE}_lines`)).name}
                         WHERE ${w.table(entity(`${SALE}_lines`)).link(relation(`${SALE}_lines_parent`))} = $2::uuid))`,
                  [[entity(SALE), entity(`${SALE}_lines`)], recordId],
                );
                await client.query('COMMIT');
              } finally {
                client.release();
              }
              assert.equal(
                plan.row(await plan.open(), 'FRAME').Missing,
                '15 EA',
              );
              await w.move(SALE, recordId, 'cancel');
            },
          );

          await t.test(
            'a person’s number stands above it, and no press touches it',
            async () => {
              const { recordId } = await w.world.create(
                OUTLOOK,
                {
                  name: 'We won the fair',
                  from: week(1),
                  up_to: week(2),
                  maybe: '20',
                  because: 'the fair',
                  // Somebody writes a method into it: it is no method's number.
                  how: 'Average of the last year',
                },
                { what: frame },
              );
              // 20 + 20 + 10 + 10 - 35 = 25.
              const row = plan.row(await plan.open(), 'FRAME');
              assert.equal(row.Missing, '25 EA');
              assert.match(
                row['How it came about']!,
                /20 EA expected \(a person’s number, up to \S+: the fair\)/u,
                'the sum takes a person’s number for a method’s',
              );
              await fired(frame, week(0), '30');
              const page = await likely.open();
              const asked = await likely.ask(page, [frame]);
              const review = /The least wrong/u.test(asked.text)
                ? asked
                : await likely.read(asked);
              assert.match(
                review.text,
                /where a person’s number stands, nothing is made/u,
              );
              await likely.confirm(review);
              const all = await kept();
              assert.deepEqual(
                [
                  all.find(({ id }) => id === recordId)?.likely,
                  all.find(({ id }) => id === first)?.likely,
                ],
                ['20', '10'],
              );
              assert.equal(
                all.length,
                3,
                `the press made more than one record: ${JSON.stringify(all)}`,
              );
              assert.ok(
                all.some(
                  ({ day, likely: many }) => day === week(3) && many !== '10',
                ),
                `a press wrote over the weeks of a person: ${JSON.stringify(all)}`,
              );
            },
          );

          await t.test('two people at once keep it once', async () => {
            await fired(frame, week(-1), '50');
            const before = (await kept()).length;
            const review = async () => {
              const asked = await likely.ask(await likely.open(), [frame]);
              return /The least wrong/u.test(asked.text)
                ? asked
                : likely.read(asked);
            };
            const both = await Promise.all([review(), review()]);
            const said = await Promise.all(
              both.map((one) => likely.confirm(one)),
            );
            const done = said.filter(({ text }) => /Done: 1 row/u.test(text));
            assert.equal(
              done.length,
              1,
              `kept by both: ${said.map(({ text }) => text.slice(0, 400)).join('\n')}`,
            );
            assert.equal((await kept()).length, before + 1);
          });

          await t.test('a second company sees and gets nothing', async () => {
            const elsewhere = randomUUID();
            w.succeeded(
              await w.world.invoke('legal_entity_create', {
                recordId: elsewhere,
                relations: {},
                values: {
                  [`${ns}field.legal_entity_name`]: 'Second company',
                  [`${ns}field.legal_entity_code`]: 'SECOND',
                  [`${ns}field.legal_entity_is_default`]: false,
                  [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
              }),
            );
            for (const [surface, over] of [
              ['custom_what_is_likely_to_come_list', OUTLOOK],
              ['custom_plan_for_made_parts_list', 'custom_orders'],
            ] as const) {
              const url = new URL('/', w.origin);
              url.searchParams.set('surface', `${ns}surface.${surface}`);
              url.searchParams.set(
                `${ns}parameter.${over}_list_legal_entity_scope`,
                elsewhere,
              );
              const response = await fetch(url, {
                headers: { cookie: 'northstar-demo-actor=manager' },
              });
              const text = pageText(await response.text());
              assert.equal(response.status, 200, text.slice(-600));
              assert.doesNotMatch(
                text,
                /FRAME|the fair/u,
                `${surface} tells of another company`,
              );
            }
          });

          await t.test('taken off, the plan is as it was', async () => {
            await w.publish({
              kind: EXPECTED.kind,
              entity: EXPECTED.entity,
              expecting: 'no',
            });
            assert.doesNotMatch((await p.open()).text, /FRAME/u);
            assert.ok((await kept()).length > 0);
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
