// postgres-suite: postgres-339 (estimate 237 s)
/**
 * BATCH-293: what one yes to many records meets of batch 291, in ONE company of
 * its own types, every figure by hand.
 * Paint: 10 on the shelf, lots L-1 and L-2 of 5 each. Three slips take 1 of L-1,
 * 2 and 1 of L-2. L-1 is held. One yes to all three: two leave, one says why it
 * stays, so 5 of L-1 and 5 - 3 = 2 of L-2 lie there. Let go, the same yes
 * takes nothing twice, and a new slip takes the 1: 4 and 2.
 * An order of 7 at 4.00 comes to 28.00. Above 20.00 the yard says yes, then the
 * books. The yard has, and one change to many lines writes 56.00.
 * The yes that is asked was for 28.00, so nobody opens 56.00 by it.
 * Forty counts are written over by one job while a clock starts a workflow of
 * the company beside it: each of the forty once, and one run.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  BOOKS,
  countDrafts,
  oneCompany,
  OPEN,
  TOTAL,
  YARD,
} from '../helpers/batch-291-design.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import { MANAGER } from '../helpers/line-stock-world.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import {
  ARRIVAL,
  companyDay,
  field,
  JOB,
  ns,
  ORDER,
} from '../helpers/part-for-record-designs.js';
import { partForRecordStepsOf } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { holdsBy, STOCK } from '../helpers/stock-hold-world.js';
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

const SLIP = STOCK.slipEntityId.slice(`${ns}entity.`.length);
const LINES = `${ORDER}_lines`;

test(
  'BATCH-293: held goods, a yes in steps and a start by the clock, met by one yes to many records',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'batch-293',
      async ({ connection, pool }) => {
        const desk = await clockDesk(
          connection,
          pool,
          'batch-293',
          [],
          [],
          oneCompany,
        );
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'batch-293',
          port: 0,
          compiledApplication: oneCompany([tallyType, ...errandDesign])
            .compiled as never,
        });
        try {
          const { tenantId, environmentId } = desk;
          const { runtime } = app;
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
          const manager = await runtime.entry.run(MANAGER, (view) =>
            Promise.resolve(view.principalId),
          );
          const jobs = runtime.bulkJobs!;
          const as = <T>(
            work: (view: Parameters<typeof jobs.look>[0]) => Promise<T>,
          ): Promise<T> => runtime.entry.run(MANAGER, work);
          /** One yes to all of these; it is not yet begun to be done. */
          const yes = async (
            type: string,
            operation: string,
            recordIds: readonly string[],
            change: object = {},
          ) => {
            const { job } = await as((view) =>
              jobs.prepare(view, COMPANY, {
                operationId: `${ns}operation.${operation}`,
                queryId: `${ns}query.${type}_list`,
                list: {
                  [`${ns}parameter.${type}_list_legal_entity_scope`]: COMPANY,
                },
                recordIds,
                change,
              }),
            );
            await as((view) =>
              jobs.begin(view, COMPANY, job.jobId, randomUUID()),
            );
            return job.jobId;
          };
          const ended = async (jobId: string) => {
            let now = await as((view) =>
              jobs.advance(view, COMPANY, jobId, 60_000),
            );
            while (now.state === 'running')
              now = await as((view) =>
                jobs.advance(view, COMPANY, jobId, 60_000),
              );
            const { state, done, skipped, failed } = now;
            const left = await as((view) => jobs.reasons(view, COMPANY, jobId));
            return {
              tally: [state, done, skipped, failed],
              why: left.map((one) => String(one.why)),
            };
          };
          const paint = await w.item('PAINT', {
            tracking: `${ns}option.item_tracking_batch`,
          });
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
              await pool.query<{ id: string; role: string }>(
                `SELECT approval_id::text AS id, approver_role_key AS role
                   FROM platform.record_move_approvals WHERE record_id=$1 AND status='PENDING' AND withdrawn_at IS NULL`,
                [order],
              )
            ).rows;
          const revision = async (order: string) =>
            (await w.world.read(ORDER, order)).revision;
          const total = async (order: string) =>
            Number((await w.world.read(ORDER, order)).values[TOTAL]);
          const ask = async (order: string) =>
            as(async (view) =>
              runtime.recordApprovals.submit(
                view,
                OPEN,
                { recordId: order, expectedRevision: await revision(order) },
                COMPANY,
              ),
            );
          const says = async (who: keyof typeof people, order: string) =>
            runtime.recordApprovals
              .decide(
                await desk.gateway.loadView(people[who]),
                (await waiting(order))[0]!.id,
                'APPROVED',
                'ok',
              )
              .then(String, (error: { code?: string }) =>
                String(error.code ?? error),
              );
          const state = async (order: string) =>
            String(
              (await w.world.read(ORDER, order)).values[
                `${ns}derived_state_field.machine.${ORDER}`
              ],
            );

          // Ten bought at 1.00: 10.00 needs the yard alone.
          const bought = await w.order(
            'Shelf',
            [{ item: paint, quantity: '10', rate: '1' }],
            true,
          );
          await t.test(
            'one yes to open two orders opens the one that everybody agreed to',
            async () => {
              const other = await w.order(
                'Other',
                [{ item: paint, quantity: '10', rate: '1' }],
                true,
              );
              await ask(bought.recordId);
              assert.equal(await says('yard', bought.recordId), 'decided');
              await ask(other.recordId);
              const opened = await ended(
                await yes(ORDER, `${ORDER}_action_open`, [
                  bought.recordId,
                  other.recordId,
                ]),
              );
              assert.deepEqual(
                opened.tally,
                ['done', 1, 0, 1],
                JSON.stringify(opened),
              );
              assert.match(opened.why[0]!, /approv|yes/iu);
              assert.notEqual(
                await state(bought.recordId),
                await state(other.recordId),
              );
            },
          );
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
            { source: bought.recordId, location: w.main },
          );
          for (const [at, lot] of ['L-1', 'L-2'].entries())
            await w.world.create(
              `${ARRIVAL}_lines`,
              {
                line_number: String(at + 1),
                description: 'Entry',
                arrived: '5',
                unit: 'EA',
                unit_cost: '1',
                lot_or_serial: lot,
              },
              {
                parent: arrival.recordId,
                product: paint,
                origin: bought.lines[0]!,
                stock_location: w.main,
              },
            );
          await w.move(ARRIVAL, arrival.recordId, 'mark_ready');
          await w.receive(arrival.recordId);

          const { movements, moved } = enoughSteps(w, pool, madeSteps(w));
          /** What lies there of each lot. */
          const lies = async () => {
            const { rows } = await pool.query<{ lot: string; n: number }>(
              `SELECT ${moved('tracking_number')} AS lot, sum(${moved('quantity_delta')})::float8 AS n
                 FROM ${movements.name} WHERE ${moved('item_id')}::text=$1 GROUP BY 1 ORDER BY 1`,
              [paint],
            );
            return rows.map(({ lot, n }) => [lot, n]);
          };
          const slip = async (name: string, lot: string, quantity: string) => {
            const { recordId } = await w.world.create(
              JOB,
              { name },
              { location: w.main },
            );
            const line = await w.world.create(
              `${JOB}_lines`,
              { line_number: '1', description: 'Part', needed: quantity },
              { parent: recordId, product: paint },
            );
            await w.move(JOB, recordId, 'open');
            return w.succeeded(
              await w.press(STOCK.takeOperationId, {
                recordId,
                quantities: [
                  { lineId: line.recordId, quantity, trackingNumber: lot },
                ],
              }),
            ).recordId;
          };
          const holds = await holdsBy(pool, {
            tenant: tenantId,
            environment: environmentId,
            principal: manager,
          });
          await t.test(
            'one yes to three slips: held paint stays, with why, and leaves by a new slip once it is let go',
            async () => {
              assert.deepEqual(await lies(), [
                ['L-1', 5],
                ['L-2', 5],
              ]);
              const slips = [
                await slip('Wall', 'L-1', '1'),
                await slip('Fence', 'L-2', '2'),
                await slip('Gate', 'L-2', '1'),
              ];
              await holds.hold({ item: paint, lot: 'L-1' });
              const { tally, why } = await ended(
                await yes(SLIP, `${SLIP}_take`, slips),
              );
              assert.deepEqual(tally, ['done', 2, 0, 1], JSON.stringify(why));
              assert.match(why[0]!, /L-1 is held since/u);
              assert.deepEqual(await lies(), [
                ['L-1', 5],
                ['L-2', 2],
              ]);
              await holds.release();
              // The same yes once more: the two that left do not leave twice,
              // and the slip of the held one is of a time before theirs.
              const again = await ended(await yes(SLIP, `${SLIP}_take`, slips));
              assert.equal(again.tally[1], 0, JSON.stringify(again));
              assert.match(again.why.join(' '), /already moved at a later/u);
              const anew = await slip('Wall again', 'L-1', '1');
              assert.deepEqual(
                (await ended(await yes(SLIP, `${SLIP}_take`, [anew]))).tally,
                ['done', 1, 0, 0],
              );
              assert.deepEqual(await lies(), [
                ['L-1', 4],
                ['L-2', 2],
              ]);
            },
          );

          const waits = await w.order(
            'Seven',
            [{ item: paint, quantity: '7', rate: '4' }],
            true,
          );
          await t.test(
            'one change to many while the books are asked: a yes to 28.00 opens no order of 56.00',
            async () => {
              const { recordId: order } = waits;
              assert.equal(await total(order), 28);
              await ask(order);
              assert.equal(await says('yard', order), 'nextStep');
              assert.deepEqual(
                (await waiting(order)).map(({ role }) => role),
                [BOOKS],
              );
              const dearer = await ended(
                await yes(LINES, `${LINES}_update`, waits.lines, {
                  [field(`${LINES}_amount`)]: { set: '56' },
                }),
              );
              assert.deepEqual(
                dearer.tally,
                ['done', 1, 0, 0],
                JSON.stringify(dearer),
              );
              assert.equal(await total(order), 56);
              // The books read 28.00: their yes to that is no yes to this.
              assert.notEqual(await says('books', order), 'decided');
              const opened = await ended(
                await yes(ORDER, `${ORDER}_action_open`, [order]),
              );
              assert.deepEqual(
                opened.tally,
                ['done', 0, 0, 1],
                JSON.stringify(opened),
              );
              // Asked anew it begins with the yard, and goes by 56.00.
              await ask(order);
              assert.deepEqual(
                (await waiting(order)).map(({ role }) => role),
                [YARD],
              );
              assert.equal(await says('yard', order), 'nextStep');
              assert.equal(await says('books', order), 'decided');
              assert.deepEqual(
                (await ended(await yes(ORDER, `${ORDER}_action_open`, [order])))
                  .tally,
                ['done', 1, 0, 0],
              );
            },
          );

          await t.test(
            'a clock starts a workflow while forty records are changed: each once, and one run',
            async () => {
              const tallies = await Promise.all(
                Array.from(
                  { length: 40 },
                  async (_, at) =>
                    (
                      await w.world.create('custom_tally', {
                        name: `Count ${String(at + 1)}`,
                        counted_for: '2027-01-04',
                        found: '1',
                      })
                    ).recordId,
                ),
              );
              const draft = await w.order(
                'Three',
                [{ item: paint, quantity: '3', rate: '2' }],
                true,
              );
              const ada = await desk.approver();
              await desk.query(
                `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
                 SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,legal_entity_id FROM platform.current_policy_memberships
                  WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND revoked_at IS NULL
                 ON CONFLICT DO NOTHING`,
                [ada.principalId, manager],
              );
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
              const jobId = await yes(
                'custom_tally',
                'custom_tally_update',
                tallies,
                { [field('custom_tally_found')]: { set: '3' } },
              );
              await desk.due(clock, await desk.today());
              const [changed] = await Promise.all([
                ended(jobId),
                desk.look().then(() => desk.work()),
              ]);
              assert.deepEqual(
                changed.tally,
                ['done', 40, 0, 0],
                JSON.stringify(changed),
              );
              const runs = await desk.clockRuns(clock);
              assert.deepEqual(
                runs.map((run) => [run.status, run.record]).sort(),
                runs.map((run) => ['COMPLETED', run.record]).sort(),
                JSON.stringify(runs),
              );
              assert.equal(
                runs.filter(({ record }) => record === draft.recordId).length,
                1,
              );
              // 40 of 3 by the job, and 3 at 2.00 is the 6.00 the run wrote.
              const made = await desk.made();
              const counts = await Promise.all(
                tallies.map(async (id) => {
                  const { revision: at, values } = await w.world.read(
                    'custom_tally',
                    id,
                  );
                  return [at, Number(values[field('custom_tally_found')])];
                }),
              );
              assert.deepEqual(counts, Array(40).fill([2, 3]));
              assert.deepEqual(
                made
                  .filter((one) => one.name === draft.recordId)
                  .map((one) => Number(one.found)),
                [6],
              );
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
