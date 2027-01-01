// postgres-suite: postgres-636 (estimate 420 s)
/**
 * ORDERED-PARTS-1 on PostgreSQL: an order that is billed in parts. By hand:
 *
 * | step, a workshop that sends grinding out    | posted | ordered | together |
 * | 10 at 12.00 ordered                         |   0.00 |  120.00 |   120.00 |
 * | 5 billed at 13.00                           |  65.00 |   60.00 |   125.00 |
 * | the other 5 billed at 13.00                 | 130.00 |    0.00 |   130.00 |
 * | the second bill is void                     |  65.00 |   60.00 |   125.00 |
 * | 2 of the first bill credited at 13.00       |  39.00 |   84.00 |   123.00 |
 * | a credit of 10.00 for no line of a bill     |  29.00 |   84.00 |   113.00 |
 *
 * | 10 at 12.00, all billed for 120.00          | 120.00 |    0.00 |   120.00 |
 * | 20.00 credited for the price, no quantity   | 100.00 |    0.00 |   100.00 |
 * | 5 of 10 billed for 100.00, 35.00 credited   |  65.00 |   60.00 |   125.00 |
 *
 * | step, an assembly, amounts only             |        |         |          |
 * | 120.00 and 80.00 ordered for it             |   0.00 |  200.00 |   200.00 |
 * | a bill of 60.00 for the first               |  60.00 |  140.00 |   200.00 |
 * | a bill of 50.00 and 25.00 for it, 80.00 for |        |         |          |
 * |   the second order                          | 215.00 |    0.00 |   215.00 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { orderedText } from '../helpers/record-part-pages.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import {
  ASSEMBLY,
  changed,
  countsByQuantity,
  countsForAssemblies,
  entity,
  JOB,
  ORDER,
  orderedPartsBase,
  SUBCONTRACT,
} from '../helpers/ordered-cost-designs.js';
import {
  OUTSIDE,
  OUTSIDE_CREDIT,
  partForRecordBooks,
} from '../helpers/part-for-record-books.js';
import { companyDay } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withoutPermission } from '../helpers/without-permission.js';

test(
  'an order billed in parts counts for what is still to come',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'ordered-parts',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          // The bill's lines can name an ordered line in three ways, which is
          // more links than one question may ask for.
          changed(orderedPartsBase(), {
            kind: 'changeSet',
            patches: ['Ordered also', 'Ordered too'].map((label) => ({
              kind: 'addLink',
              entity: entity(`${OUTSIDE}_lines`),
              label,
              target: entity(`${ORDER}_lines`),
            })),
          }),
          {
            kind: 'changeSet',
            patches: [countsByQuantity, countsForAssemblies],
          },
          'ordered-parts',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
          const service = (sku: string) =>
            w.item(sku, {
              inventory_policy: `${NS}:option.item_inventory_policy_non_stocked`,
            });
          const page = async (
            type: string,
            recordId: string,
            actor: DemoActor = 'manager',
          ) => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${NS}:surface.${type}_detail`);
            url.searchParams.set('record', recordId);
            url.searchParams.set(
              `${NS}:parameter.${type}_get_legal_entity_scope`,
              COMPANY,
            );
            const response = await fetch(url, {
              headers: { cookie: `northstar-demo-actor=${actor}` },
            });
            assert.equal(response.status, 200);
            const html = await response.text();
            const said = orderedText(html);
            assert.ok(said, 'the page says nothing of what is ordered');
            return said;
          };
          const figures = async (type: string, recordId: string) =>
            /CAD (\S+) (\S+) (\S+)/u
              .exec(await page(type, recordId))
              ?.slice(1) ?? null;
          type Line = readonly [
            values: Record<string, string>,
            links: Record<string, string>,
          ];
          /** An issued bill or credit; the IDs of it and of its lines. */
          const paper = async (
            type: string,
            entries: readonly Line[],
            currency = 'CAD',
          ) => {
            const { recordId } = await w.world.create(
              type,
              { name: 'Paper', currency, document_date: companyDay() },
              { supplier: w.supplier },
            );
            const lines: string[] = [];
            for (const [at, [values, links]] of entries.entries())
              lines.push(
                (
                  await w.world.create(
                    `${type}_lines`,
                    { line_number: String(at + 1), item: 'Work', ...values },
                    { parent: recordId, ...links },
                  )
                ).recordId,
              );
            await w.posted(`${NS}:operation.${type}_action_issue`, recordId);
            return { recordId, lines };
          };
          const voided = async (type: string, recordId: string) => {
            const done = await w.world.invoke(`${type}_action_void`, {
              recordId,
              expectedRevision: (await w.world.read(type, recordId)).revision,
              arguments: {},
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          /** A job with one line of work, ordered at this price for each. */
          const ordered = async (
            name: string,
            quantity: string,
            rate: string,
          ) => {
            const work = await service(name);
            const job = (await w.job(name, [[work, '1']], true)) as {
              recordId: string;
              lines: string[];
            };
            const order = await w.order(`Order ${name}`, [
              { item: work, quantity, rate, for: job.lines[0]! },
            ]);
            return { job: job.recordId, order, line: order.lines[0]! };
          };

          await t.test('grinding by quantity: 10 at 12.00', async () => {
            const { job, line } = await ordered('GRIND', '10', '12');
            const links = { job, ordered_as: line };
            assert.deepEqual(await figures(JOB, job), [
              '0.00',
              '120.00',
              '120.00',
            ]);
            const five = { quantity: '5', unit: 'EA', amount: '65' };
            const first = await paper(OUTSIDE, [[five, links]]);
            assert.deepEqual(
              await figures(JOB, job),
              ['65.00', '60.00', '125.00'],
              'half is billed, and the other half is not what is still ordered',
            );
            assert.match(
              await page(JOB, job),
              /10 EA ordered for 120\.00, 5 EA billed for 65\.00 CAD\. The 5 EA not billed yet still count, at the ordered price: 60\.00\./u,
            );
            const second = await paper(OUTSIDE, [[five, links]]);
            assert.deepEqual(
              await figures(JOB, job),
              ['130.00', '0.00', '130.00'],
              'all is billed, and something still counts as ordered',
            );
            assert.match(
              await page(JOB, job),
              /10 EA billed for 130\.00 CAD\. All of it is billed/u,
            );
            await voided(OUTSIDE, second.recordId);
            assert.deepEqual(await figures(JOB, job), [
              '65.00',
              '60.00',
              '125.00',
            ]);
            await paper(OUTSIDE_CREDIT, [
              [
                { quantity: '2', unit: 'EA', amount: '26' },
                { job, bill_line: first.lines[0]! },
              ],
            ]);
            assert.deepEqual(
              await figures(JOB, job),
              ['39.00', '84.00', '123.00'],
              'what the supplier credited did not come back',
            );
            assert.match(
              await page(JOB, job),
              /3 EA billed for 39\.00 CAD, after 26\.00 the supplier credited\. The 7 EA not billed yet/u,
            );
            assert.doesNotMatch(await page(JOB, job), /gives nothing back/u);
            await paper(OUTSIDE_CREDIT, [
              [{ amount: '10' }, { job, ordered_as: line }],
            ]);
            assert.deepEqual(
              await figures(JOB, job),
              ['29.00', '84.00', '113.00'],
              'a credit for no line of a bill changed what is ordered',
            );
            assert.match(
              await page(JOB, job),
              /1 line of a supplier’s credit gives nothing back to what is ordered/u,
            );
            // Its cost is taken off another job, so nothing is off this one.
            const other = await ordered('GRIND-2', '1', '1');
            await paper(OUTSIDE_CREDIT, [
              [
                { quantity: '1', unit: 'EA', amount: '13' },
                { job: other.job, bill_line: first.lines[0]! },
              ],
            ]);
            assert.deepEqual(
              await figures(JOB, job),
              ['29.00', '84.00', '113.00'],
              'a credit of another job gave back what is ordered for this one',
            );
            assert.match(
              await page(JOB, job),
              /2 lines of a supplier’s credit give nothing back/u,
            );
          });

          await t.test(
            'a credit for the price gives no quantity back',
            async () => {
              const billedAndCredited = async (
                name: string,
                quantity: string,
                amount: string,
                credit: string,
                link = 'ordered_as',
              ) => {
                const { job, line } = await ordered(name, '10', '12');
                const bill = await paper(OUTSIDE, [
                  [
                    { quantity, unit: 'EA', amount },
                    { job, [link]: line },
                  ],
                ]);
                const back = await paper(OUTSIDE_CREDIT, [
                  [{ amount: credit }, { job, bill_line: bill.lines[0]! }],
                ]);
                return { job, back };
              };
              const all = await billedAndCredited('PLANE', '10', '120', '20');
              assert.deepEqual(
                await figures(JOB, all.job),
                ['100.00', '0.00', '100.00'],
                'a lower price made finished work ordered again',
              );
              assert.match(
                await page(JOB, all.job),
                /10 EA billed for 100\.00 CAD, after 20\.00 the supplier credited\. All of it is billed, .* A credit without a quantity in EA lowers what was billed and gives no quantity back/u,
              );
              const half = await billedAndCredited(
                'DRILL',
                '5',
                '100',
                '35',
                'ordered_too',
              );
              assert.deepEqual(await figures(JOB, half.job), [
                '65.00',
                '60.00',
                '125.00',
              ]);
              // A credit that is void takes nothing off.
              await voided(OUTSIDE_CREDIT, half.back.recordId);
              assert.deepEqual(await figures(JOB, half.job), [
                '100.00',
                '60.00',
                '160.00',
              ]);
              assert.doesNotMatch(await page(JOB, half.job), /credit/u);
            },
          );

          await t.test(
            'another unit, or none, goes by the amounts until the order is closed',
            async () => {
              const { job, order, line } = await ordered('TURN', '10', '12');
              const links = { job, ordered_as: line };
              const hours = await paper(OUTSIDE, [
                [{ quantity: '5', unit: 'HR', amount: '65' }, links],
              ]);
              assert.deepEqual(
                await figures(JOB, job),
                ['65.00', '55.00', '120.00'],
                'five hours were taken for five pieces',
              );
              await voided(OUTSIDE, hours.recordId);
              await paper(OUTSIDE, [[{ amount: '110' }, links]]);
              assert.deepEqual(await figures(JOB, job), [
                '110.00',
                '10.00',
                '120.00',
              ]);
              await w.move(ORDER, order.recordId, 'close');
              assert.equal(await figures(JOB, job), null);
            },
          );

          await t.test(
            'an assembly: amounts, two orders, one bill',
            async () => {
              const coat = await service('COAT');
              const assembly = (
                await w.world.create(ASSEMBLY, { name: 'Gate frame' })
              ).recordId;
              const orderOf = async (
                name: string,
                amount: string,
                currency = 'CAD',
              ) => {
                const { recordId } = await w.world.create(
                  ORDER,
                  { name, currency },
                  { supplier: w.supplier, location: w.main },
                );
                const line = await w.world.create(
                  `${ORDER}_lines`,
                  {
                    line_number: '1',
                    description: 'Coating',
                    requested: '1',
                    unit: 'EA',
                    unit_rate: amount,
                    amount,
                  },
                  { parent: recordId, product: coat, for_assembly: assembly },
                );
                await w.move(ORDER, recordId, 'open');
                return line.recordId;
              };
              const one = await orderOf('Order A', '120');
              const two = await orderOf('Order B', '80');
              const for_ = (line: string) => ({ assembly, ordered_as: line });
              await paper(SUBCONTRACT, [[{ amount: '60' }, for_(one)]]);
              assert.deepEqual(
                await figures(ASSEMBLY, assembly),
                ['60.00', '140.00', '200.00'],
                'the first bill took the place of the whole order',
              );
              assert.match(
                await page(ASSEMBLY, assembly),
                /ordered 120\.00, billed 60\.00 CAD\. The other 60\.00 still counts as ordered\./u,
              );
              // One bill for both orders, two of its lines for the first.
              const joint = await paper(SUBCONTRACT, [
                [{ amount: '50' }, for_(one)],
                [{ amount: '25' }, for_(one)],
                [{ amount: '80' }, for_(two)],
              ]);
              assert.deepEqual(
                await figures(ASSEMBLY, assembly),
                ['215.00', '0.00', '215.00'],
                'more than was ordered is billed, and it is not 0.00 ordered',
              );
              assert.match(
                await page(ASSEMBLY, assembly),
                /ordered 120\.00, billed 135\.00 CAD, 15\.00 more\./u,
              );
              assert.match(
                await page(ASSEMBLY, assembly),
                /Nothing is ordered for this record that is not billed\./u,
              );
              await voided(SUBCONTRACT, joint.recordId);
              assert.deepEqual(await figures(ASSEMBLY, assembly), [
                '60.00',
                '140.00',
                '200.00',
              ]);
              // An order in another currency than its bill: said, not compared.
              const abroad = await orderOf('Order C', '50', 'USD');
              assert.match(
                await page(ASSEMBLY, assembly),
                /USD 0\.00 50\.00 50\.00/u,
              );
              await paper(SUBCONTRACT, [[{ amount: '70' }, for_(abroad)]]);
              const shown = await page(ASSEMBLY, assembly);
              assert.match(shown, /CAD 130\.00 140\.00 270\.00/u);
              assert.doesNotMatch(shown, /USD 0\.00/u);
              assert.match(
                shown,
                /ordered 50\.00 USD, billed in another currency, so the two are not compared\./u,
              );
            },
          );

          await t.test(
            'who may not read the credits is told no figure',
            async () => {
              const { job } = await ordered('WELD', '2', '64.13');
              assert.match(await page(JOB, job, 'buyer'), /128\.26/u);
              const { rows } = await pool.query<{
                tenant: string;
                environment: string;
                principal: string;
              }>(
                `SELECT tenant_id::text AS tenant, environment_id::text AS environment, principal_id::text AS principal
               FROM platform.current_policy_memberships WHERE principal_id = $1
                AND environment_id IN (SELECT id FROM platform.environments WHERE trial_of IS NULL) LIMIT 1`,
                [
                  await w.runtime.entry.run(
                    { headers: { cookie: 'northstar-demo-actor=buyer' } },
                    (view) => Promise.resolve(view.principalId),
                  ),
                ],
              );
              const { tenant, environment, principal } = rows[0]!;
              const restore = await withoutPermission(
                { admin: pool, tenant, environment } as never,
                { principal } as never,
                `${NS}:permission.${OUTSIDE_CREDIT}_read`,
              );
              try {
                assert.doesNotMatch(
                  await page(JOB, job, 'buyer'),
                  /\d{2}\.\d{2}/u,
                  'the figure was told without the credits it leaves out',
                );
              } finally {
                await restore();
              }
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
