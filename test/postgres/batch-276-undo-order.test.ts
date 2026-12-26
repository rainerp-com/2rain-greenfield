// postgres-suite: postgres-659 (estimate 170 s)
/**
 * BATCH-276, START-UNDO-1 beside ORDERED-PARTS-1: one press on a job orders its
 * parts, and the page counts them as ordered; one yes takes the order back, and
 * "Ordered cost" is what it was. By hand:
 *
 * | step                                      | posted | ordered | together |
 * | 10 at 12.00 ordered by hand               |   0.00 |  120.00 |   120.00 |
 * | the press: 2 at 40.00 and 3 at 5.50       |   0.00 |  216.50 |   216.50 |
 * | the undo                                  |   0.00 |  120.00 |   120.00 |
 * | pressed again and sent; the undo refused  |   0.00 |  216.50 |   216.50 |
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { FOR_JOB, JOB, ORDER } from '../helpers/ordered-cost-designs.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import { entity, relation } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  PRESS,
  UNDO,
  undoOrdersBase,
  undoOrdersChange,
} from '../helpers/undo-orders-design.js';

test(
  'the undo of a press that ordered parts puts what is ordered back',
  { timeout: 900_000 },
  (t) =>
    withEphemeralPostgres(
      'batch-276-undo-order',
      async ({ connection, pool }) => {
        const base = undoOrdersBase();
        const w = await partForRecordService(
          base,
          undoOrdersChange(base),
          'batch-276-undo-order',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
          const gateway = w.runtime.operationGateway;
          const mediation = w.runtime.operationMediation;
          /** Posted, ordered and together, as the page of the job says them. */
          const figures = async (job: string) => {
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${NS}:surface.${JOB}_detail`);
            url.searchParams.set('record', job);
            url.searchParams.set(
              `${NS}:parameter.${JOB}_get_legal_entity_scope`,
              COMPANY,
            );
            const html = await (await fetch(url, w.manager)).text();
            const at = html.indexOf('data-record-ordered=');
            assert.ok(at > 0, 'the page says nothing of what is ordered');
            return /CAD (\S+) (\S+) (\S+)/u
              .exec(
                html
                  .slice(at, html.indexOf('</div>', at))
                  .replace(/<[^>]+>/gu, ' ')
                  .replace(/\s+/gu, ' '),
              )
              ?.slice(1);
          };
          const orders = w.table(entity(ORDER));
          /** The orders the press made for this job, the latest first. */
          const made = async (job: string) =>
            (
              await pool.query<{ id: string }>(
                `SELECT record_id::text AS id FROM ${orders.name}
                  WHERE ${orders.link(relation(`${ORDER}_job`))} = $1
                  ORDER BY age(xmin)`,
                [job],
              )
            ).rows.map(({ id }) => id);
          const state = async (order: string) =>
            String(
              (await w.world.read(ORDER, order)).values[
                `${NS}:derived_state_field.machine.${ORDER}`
              ],
            ).split(`${ORDER}_`)[1];
          const revision = async (job: string) =>
            (await w.world.read(JOB, job)).revision;
          const pressed = async (job: string) =>
            w.succeeded(
              await w.press(PRESS, {
                recordId: job,
                expectedRevision: await revision(job),
              }),
            );
          /** Read, reason and yes; what it answers, or why not. */
          const undo = (job: string) =>
            w.runtime.entry.run(w.manager, async (view) => {
              const expectedRevision = await revision(job);
              const shown = await gateway.previewTaskStep(view, UNDO, {
                recordId: job,
                expectedRevision,
                company: COMPANY,
              });
              if (shown?.kind !== 'preview')
                return String((shown as { message?: string } | null)?.message);
              const input = {
                recordId: job,
                expectedRevision,
                arguments: { reason: 'the wrong shop' },
                read: String(shown.carries?.read),
              } as Record<string, ImmutableJsonValue>;
              const done = await gateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: UNDO,
                  input,
                  idempotencyKey: randomUUID(),
                  confirmationGrant: mediation.issueOrdinaryGrant(
                    view,
                    UNDO,
                    input,
                  ),
                },
                mediation.issueInvocation(view, 'UI', COMPANY),
              );
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
              return (
                done.capabilityResult as { notes?: string[] }
              ).notes?.join(' ');
            });

          const service = (sku: string) =>
            w.item(sku, {
              inventory_policy: `${NS}:option.item_inventory_policy_non_stocked`,
            });
          const [shaft, seal] = [await service('SHAFT'), await service('SEAL')];
          const { recordId: job } = await w.world.create(
            JOB,
            { name: 'Pump house', currency: 'CAD' },
            { customer: w.customer, location: w.main, shop: w.supplier },
          );
          const lines: string[] = [];
          for (const [k, [product, needed, rate, amount]] of (
            [
              [shaft, '2', '40', '80'],
              [seal, '3', '5.5', '16.5'],
            ] as const
          ).entries())
            lines.push(
              (
                await w.world.create(
                  `${JOB}_lines`,
                  {
                    line_number: String(k + 1),
                    description: 'Part',
                    needed,
                    unit: 'EA',
                    rate,
                    amount,
                  },
                  { parent: job, product },
                )
              ).recordId,
            );
          await w.move(JOB, job, 'open');
          await w.order('By hand', [
            { item: shaft, quantity: '10', rate: '12', for: lines[0]! },
          ]);

          await t.test(
            '120.00 ordered; with the press 216.50; undone 120.00',
            async () => {
              assert.deepEqual(await figures(job), [
                '0.00',
                '120.00',
                '120.00',
              ]);
              await pressed(job);
              assert.deepEqual(
                await figures(job),
                ['0.00', '216.50', '216.50'],
                'what the press ordered does not count',
              );
              const [order] = await made(job);
              const { rows } = await pool.query<{ n: string }>(
                `SELECT count(*)::text AS n FROM ${w.table(entity(`${ORDER}_lines`)).name}
                  WHERE ${w.table(entity(`${ORDER}_lines`)).link(relation(`${ORDER}_lines_parent`))} = $1
                    AND ${w.table(entity(`${ORDER}_lines`)).link(relation(FOR_JOB))} = ANY($2::uuid[])`,
                [order, lines],
              );
              assert.equal(rows[0]!.n, '2', 'a line is ordered for no line');
              assert.equal(await undo(job), 'Undone: 1 record is called off.');
              assert.equal(await state(order!), 'cancelled');
              assert.deepEqual(
                await figures(job),
                ['0.00', '120.00', '120.00'],
                'an order that was called off still counts',
              );
            },
          );

          await t.test(
            'pressed again and sent to the shop: refused, and 216.50 stays',
            async () => {
              await pressed(job);
              const [order] = await made(job);
              assert.equal(await state(order!), 'draft');
              await w.move(ORDER, order!, 'open');
              assert.deepEqual(await figures(job), [
                '0.00',
                '216.50',
                '216.50',
              ]);
              assert.match(
                await undo(job).then(String),
                /something has happened with what this press made, so none of it is taken back\. .*was moved on since\./u,
              );
              assert.equal(await state(order!), 'open');
              assert.deepEqual(await figures(job), [
                '0.00',
                '216.50',
                '216.50',
              ]);
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
