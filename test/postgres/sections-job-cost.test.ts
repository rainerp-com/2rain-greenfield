// postgres-suite: postgres-488 (estimate 300 s)
/**
 * SECTIONS-ONE-BILL-1 on PostgreSQL: a job's page says what suppliers still
 * have to deliver or bill for it, as an amount, and one margin: billed less all
 * cost. The workshop of PROOF-2, set up with the changes of Customize; every
 * record and press goes through the operation its page sends, and every figure
 * is read from the page or from the reader behind it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { orderedForRead } from '../../packages/postgres-provider/src/ordered-for-read.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BUILD_STEPS,
  JOB,
  ORDER,
  OUTSIDE,
  PRICE,
  TYPES,
} from '../helpers/proof2-make-build.js';
import { withMakeWorld } from '../helpers/proof2-make-open.js';
import { day, workshop } from '../helpers/proof2-make-world.js';
import { N, entity } from '../helpers/proof-names.js';
import { link, type Step } from '../helpers/three-in-one-setup.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** A bill for outside work that names the line of the order it is for. */
const NAMES_THE_ORDER: Step = {
  name: 'An outside bill names the order line',
  draft: () =>
    link(
      entity(`${OUTSIDE}_lines`),
      'Order line',
      entity(`${ORDER}_lines`),
      false,
    ),
};

test(
  'what is on order for a job, and its one margin',
  {
    timeout: 1_200_000,
  },
  (t) =>
    withMakeWorld(
      'sections-job-cost',
      [...BUILD_STEPS, NAMES_THE_ORDER],
      async (company) => {
        const w = await workshop(company);
        await w.enableAll();
        const { runtime } = w.app;
        const page = (job: string) => w.page(JOB, job);
        /** The amounts of the panel, line by line, as the page's reader has them. */
        const open = async (job: string) => {
          const supply = await runtime.entry.run(MANAGER, (view) =>
            orderedForRead(runtime.queryGateway, w.pool).forRecord(
              view,
              COMPANY,
              { entityId: entity(JOB), recordId: job },
            ),
          );
          assert.ok(supply?.status === 'ready', JSON.stringify(supply));
          return supply.lines.flatMap(({ orders }) =>
            orders.map((one) =>
              one.open && one.open !== 'withheld'
                ? `${String(one.open.currency)} ${one.open.amount}`
                : one.open,
            ),
          );
        };
        const billOf = async (
          line: string | undefined,
          amount: string,
          quantity?: string,
        ) => {
          const bill = await w.create(
            OUTSIDE,
            { name: 'Coating', currency: 'CAD', document_date: day() },
            { supplier: w.supplier },
          );
          await w.create(
            `${OUTSIDE}_lines`,
            {
              line_number: '1',
              item: 'Coating',
              amount,
              ...(quantity && { quantity }),
            },
            { parent: bill, ...(line && { order_line: line }) },
          );
          return bill;
        };

        await t.test(
          '102.00 on order; a draft bill leaves it, the issued one takes it off, and its void brings it back',
          async () => {
            const coating = await w.item('COATING', {
              inventory_policy: `${N}option.item_inventory_policy_non_stocked`,
            });
            const job = await w.job('Coated', [[coating, '1']], {}, {}, false);
            const order = await w.buy([[coating, '1', '102']], {
              forLine: job.lines[0]!,
            });
            assert.deepEqual(await open(job.id), ['CAD 102.00']);
            assert.match(
              await page(job.id),
              /Received Still to deliver or bill .*1 EA — 0 EA CAD 102\.00/u,
            );
            const bill = await billOf(order.lines[0], '102');
            assert.deepEqual(await open(job.id), ['CAD 102.00']);
            await w.posted(`${OUTSIDE}_action_issue`, bill);
            assert.deepEqual(await open(job.id), ['CAD 0.00']);
            assert.doesNotMatch(
              await page(job.id),
              /Suppliers still have to deliver or bill/u,
            );
            assert.equal(
              await w.tried(
                `${OUTSIDE}_action_void`,
                await w.onRecord(OUTSIDE, bill, {}),
              ),
              'succeeded',
            );
            assert.deepEqual(await open(job.id), ['CAD 102.00']);
            // Received and not billed: it is still to be billed.
            await order.receive();
            assert.deepEqual(await open(job.id), ['CAD 102.00']);
          },
        );

        await t.test(
          'who may not read the orders, or a kind of supplier bill, is told no amount',
          async () => {
            const wax = await w.item('WAX', {
              inventory_policy: `${N}option.item_inventory_policy_non_stocked`,
            });
            const job = await w.job('Waxed', [[wax, '1']], {}, {}, false);
            await w.buy([[wax, '1', '61.5']], { forLine: job.lines[0]! });
            const without = async (type: string, run: () => Promise<void>) => {
              const id = `${N}permission.${type}_read`;
              const taken = await w.pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
                [id],
              );
              assert.ok(taken.rowCount, `nobody held ${id}`);
              try {
                await run();
              } finally {
                await w.pool.query(
                  'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
                  [id],
                );
              }
            };
            assert.deepEqual(await open(job.id), ['CAD 61.50']);
            await without(OUTSIDE, async () => {
              assert.deepEqual(
                await open(job.id),
                ['withheld'],
                'an amount is told to somebody who may not read the bills',
              );
              const shown = await page(job.id);
              assert.match(shown, /1 EA — 0 EA Not shown to you/u);
              assert.doesNotMatch(shown, /61\.50|Suppliers still have/u);
            });
            await without(ORDER, async () => {
              assert.doesNotMatch(await page(job.id), /61\.50/u);
            });
            assert.deepEqual(await open(job.id), ['CAD 61.50']);
          },
        );

        await t.test(
          'two orders for one job: one sum; what is ordered for another job is not in it',
          async () => {
            const valve = await w.item('VALVE');
            const job = await w.job('Valves', [[valve, '5']], {}, {}, false);
            const other = await w.job('Other', [[valve, '1']], {}, {}, false);
            await w.buy([[valve, '3', '1000.25']], { forLine: job.lines[0]! });
            await w.buy([[valve, '2', '10']], { forLine: job.lines[0]! });
            await w.buy([[valve, '1', '7']], { forLine: other.lines[0]! });
            assert.deepEqual((await open(job.id)).sort(), [
              'CAD 20.00',
              'CAD 3000.75',
            ]);
            assert.match(
              await page(job.id),
              /Suppliers still have to deliver or bill CAD 3,020\.75 for this record/u,
            );
          },
        );

        await t.test(
          '600.00 billed less 29.00 of parts, 98.00 outside and 85.50 of labour is 387.50, in one figure',
          async () => {
            const clamp = await w.item('CLAMP');
            await (await w.buy([[clamp, '10', '7.25']])).receive();
            const job = await w.job('Section', [[clamp, '4']]);
            await w.take(job.id);
            await w.clocked(JOB, job.id, 135);
            const outside = await billOf(undefined, '98');
            const [line] = await w.linesOf(OUTSIDE, outside);
            await w.edit(`${OUTSIDE}_lines`, line!, {}, { job: job.id });
            await w.posted(`${OUTSIDE}_action_issue`, outside);
            const price = await w.create(
              PRICE,
              { line_number: '1', section: 'All', agreed: '600' },
              { parent: job.id },
            );
            // An hour without a rate is named, and there is no margin.
            assert.match(
              await page(job.id),
              /The margin is not shown, because 1 time entry has no pay rate on its work day\./u,
            );
            await w.payRate(job.id, '38', day(40));
            const bill = (
              await w.press(`${JOB}_customer_invoices_generate`, {
                ...(await w.onRecord(JOB, job.id)),
                shares: [{ lineId: price, upTo: '100' }],
              })
            ).capabilityResult as { documentId: string };
            const margin = (figures: string) =>
              new RegExp(
                `All cost Margin CAD ${figures.replaceAll('.', '\\.')} `,
                'u',
              );
            // A draft is not billed yet.
            assert.match(
              await page(job.id),
              margin('0.00 127.00 85.50 212.50 -212.50'),
            );
            await w.edit(TYPES.invoice, bill.documentId, {
              document_date: day(),
            });
            await w.posted(`${TYPES.invoice}_action_issue`, bill.documentId);
            const shown = await page(job.id);
            assert.match(shown, margin('600.00 127.00 85.50 212.50 387.50'));
            assert.doesNotMatch(
              shown,
              /473\.00|-127\.00|Margin after labour|Invoiced less cost/u,
              'a second margin stands on the page',
            );
          },
        );
      },
    ),
);
