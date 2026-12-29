// postgres-suite: postgres-860 (estimate 240 s)
/**
 * DEMAND-1 on PostgreSQL: what is real eats up what was expected, in a company
 * that said nothing else of what is enough. A finished order goes on eating; what
 * a record that makes something takes does not, unless the numbers stand for
 * everything that goes out; and whoever may not read one of the lists it rests
 * on is told no other figure.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  timeAfter,
  timeOf,
} from '../../packages/canonical-model/src/expected-need.js';
import { COMPANY } from '../agent/agent-world.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import {
  EXPECTED,
  expectedAlone,
  FIRINGS,
  OUTLOOK,
} from '../helpers/expected.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import { NEEDED_ON, SALE } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import {
  companyDay,
  entity,
  field,
  JOB,
  ns,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'DEMAND-1: real orders eat up the expected ones, and rights come first',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'expected-need-real',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          expectedAlone(),
          undefined,
          'expected-need-real',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
          const plan = buyingPages(w, pool, 'plan');
          const order = buyingPages(w, pool);
          const likely = buyingPages(w, pool, 'expected');
          const m = madeSteps(w);
          const { writtenAgo } = enoughSteps(w, pool, m);
          const running = timeOf(companyDay(0), 'week');
          const week = (n: number) => timeAfter(running, 'week', n - 1);
          const vase = await w.item('VASE', { lead_time_days: '7' });
          const slip = await w.item('SLIP', { lead_time_days: '0' });
          const expects = async (
            what: string,
            from: string,
            until: string | undefined,
            maybe: string,
          ) =>
            w.world.create(
              OUTLOOK,
              { name: 'Kept', from, ...(until && { up_to: until }), maybe },
              { what },
            );
          const missing = async (code: string) => {
            const page = await plan.open();
            assert.equal(page.status, 200, page.text.slice(-600));
            return page.text.includes(`${code} · `)
              ? plan.row(page, code).Missing
              : 'not there';
          };
          await expects(vase, week(1), week(4), '10');
          await expects(slip, week(1), undefined, '10');
          await w.world.create(
            FIRINGS,
            { name: 'One', fired: week(0), so_many: '4' },
            { what: vase },
          );

          await t.test(
            'without anything else of what is enough, it counts on both lists',
            async () => {
              // A week to arrive: this week and the next.
              assert.equal(await missing('VASE'), '20 EA');
              assert.equal(
                order.row(await order.open(), 'VASE')['To order'],
                '20 EA',
              );
              assert.equal(await missing('SLIP'), '10 EA');
            },
          );

          await t.test(
            'an order of this week eats, open and once it is closed',
            async () => {
              const sale = await m.sale('Four', [[vase, '4']], week(2));
              // 10 this week, and 4 with 6 more in the next.
              assert.equal(await missing('VASE'), '20 EA');
              await w.move(SALE, sale, 'close');
              // The four went out: six more are still likely in that week.
              assert.equal(await missing('VASE'), '16 EA');
            },
          );

          await t.test('a draft of an order eats nothing', async () => {
            await m.sale('Only a draft', [[vase, '9']], week(1), true);
            assert.equal(await missing('VASE'), '16 EA');
          });

          await t.test(
            'what a job takes comes on top, as a draft and once it is open',
            async (t) => {
              const { recordId } = await w.world.create(
                JOB,
                { name: 'Plates', how_many: '1', ready_by: companyDay(0) },
                { location: w.main, makes: vase },
              );
              const { recordId: plates } = await w.world.create(
                `${JOB}_lines`,
                { line_number: '1', description: 'Part', needed: '30' },
                { parent: recordId, product: slip },
              );
              assert.equal(await missing('SLIP'), '40 EA');
              await w.move(JOB, recordId, 'open');
              assert.equal(await missing('SLIP'), '40 EA');
              await w.publish({ ...EXPECTED, standsFor: 'everything' });
              assert.equal(await missing('SLIP'), '30 EA');
              await t.test(
                'an old job eats no new week’s number, as a draft and once it is open',
                async () => {
                  const { recordId: cups } = await w.world.create(
                    JOB,
                    { name: 'Cups', how_many: '1', ready_by: companyDay(0) },
                    { location: w.main, makes: vase },
                  );
                  const line = await w.world.create(
                    `${JOB}_lines`,
                    { line_number: '1', description: 'Part', needed: '5' },
                    { parent: cups, product: slip },
                  );
                  // Both are of this week, though they should have begun: 35.
                  assert.equal(await missing('SLIP'), '35 EA');
                  await writtenAgo([recordId, plates], 21);
                  // Thirty of the old one, five of the new one and five more.
                  assert.equal(await missing('SLIP'), '40 EA');
                  await writtenAgo([cups, line.recordId], 21);
                  assert.equal(await missing('SLIP'), '45 EA');
                  await w.move(JOB, cups, 'open');
                  assert.equal(await missing('SLIP'), '45 EA');
                  await w.move(JOB, cups, 'cancel');
                },
              );
              await t.test(
                'closed after a part went out and written again, it eats once',
                async () => {
                  const glaze = await w.item('GLAZE', { lead_time_days: '0' });
                  await expects(glaze, week(1), undefined, '40');
                  await m.stock(glaze, '14');
                  const job = async (name: string, needed: string) => {
                    const made = await w.world.create(
                      JOB,
                      { name },
                      { location: w.main },
                    );
                    const line = await w.world.create(
                      `${JOB}_lines`,
                      { line_number: '1', description: 'Part', needed },
                      { parent: made.recordId, product: glaze },
                    );
                    await w.move(JOB, made.recordId, 'open');
                    return { recordId: made.recordId, line: line.recordId };
                  };
                  const first = await job('Twenty', '14');
                  await w.confirmTake(await w.takeSlip(first.recordId));
                  // Of twenty, fourteen went out.
                  const parts = w.table(entity(`${JOB}_lines`));
                  await pool.query(
                    `UPDATE ${parts.name} SET ${parts.column(field(`${JOB}_lines_needed`))} = 20 WHERE record_id = $1`,
                    [first.line],
                  );
                  assert.equal(await missing('GLAZE'), '26 EA');
                  await w.move(JOB, first.recordId, 'close');
                  await job('The other six', '6');
                  // 14 went out and 6 are still to go: 20 more are likely.
                  assert.equal(await missing('GLAZE'), '26 EA');
                },
              );
              await w.publish(EXPECTED);
              assert.equal(await missing('SLIP'), '40 EA');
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
              assert.deepEqual(asked, [
                'northstar.buying:source.made_plan',
                'northstar.buying:source.to_order',
                'northstar.expected:source.things_custom_kiln_outlook',
                'northstar.expected:source.times_custom_kiln_outlook',
              ]);
            },
          );

          await t.test(
            'a hidden quantity or day of the orders tells nothing',
            async () => {
              const { queryGateway } = w.runtime;
              const ask = queryGateway.previewWithheldFields.bind(queryGateway);
              assert.equal(await missing('VASE'), '15 EA');
              for (const hidden of [
                `${ns}field.${SALE}_lines_sold`,
                NEEDED_ON,
              ]) {
                // Answered as for who may not read this field.
                queryGateway.previewWithheldFields = async (...asked) =>
                  new Set([...(await ask(...asked)), hidden]);
                try {
                  for (const page of [await plan.open(), await order.open()]) {
                    assert.equal(page.status, 200, page.text.slice(-600));
                    assert.doesNotMatch(
                      page.text,
                      /\d+ EA/u,
                      `it is told by who may not see ${hidden}`,
                    );
                  }
                } finally {
                  queryGateway.previewWithheldFields = ask;
                }
              }
            },
          );

          await t.test(
            'without the numbers there is no plan, and no smaller one',
            async () => {
              const right = (on: boolean) =>
                pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
                    WHERE permission_id=$1 AND revoked_at IS ${on ? 'NOT NULL' : 'NULL'}`,
                  [`${ns}permission.${OUTLOOK}_read`],
                );
              assert.ok((await right(false)).rowCount);
              try {
                for (const page of [await plan.open(), await order.open()])
                  assert.doesNotMatch(page.text, /\d+ EA/u);
                const page = await likely.open();
                assert.doesNotMatch(page.text, /Too little history|VASE/u);
              } finally {
                await right(true);
              }
              // Sixteen, less the one that is being made.
              assert.equal(await missing('VASE'), '15 EA');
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
