// postgres-suite: postgres-57 (estimate 170 s)
/**
 * ATOMIC-TASK S1 on PostgreSQL (`docs/design-notes/ATOMIC-TASK.md` §12 S1):
 * the repair order's "Parts used" is ONE Task -- take the parts, confirm the
 * slip, move the order -- whose steps commit together or not at all.
 *
 * Built through the Customize service a person uses (PARTS-FROM-STOCK's
 * "Lines take stock" with `take: {when: 'move'}`), 10 of an item at the van.
 * Each subtest makes its own repair order, so a control kills only its own.
 *
 * A repair order is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { fld } from '../helpers/line-stock-fixture.js';
import { prepareLineStockWorld, STATE } from '../helpers/line-stock-world.js';
import { lineStockTaskHooks } from '../../packages/postgres-provider/src/line-stock-draft.js';
import { anyHeldTask } from '../../packages/postgres-provider/src/record-writer-transaction.js';
import {
  acquireStockIdentityLocks,
  acquireTaskStockLocks,
  assertStockIdentityLocksHeld,
  planStockIdentityLocks,
  releaseTaskStockLocks,
} from '../../packages/postgres-provider/src/stock-serializer.js';
import {
  TASK_REQUEST_VERSION,
  taskStepKey,
  type TaskRefusedError,
} from '../../packages/runtime/src/atomic-task-contract.js';
import {
  parsePinnedOperationCatalog,
  taskGatewayHooks,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const RO_STATE = `${NS}:derived_state_field.machine.custom_repair_order`;
const state = (local: string) => `${NS}:state.custom_repair_order_${local}`;
const MOVE = `${NS}:operation.custom_repair_order_action_parts_used`;
const ACTION = `${NS}:action.custom_repair_order_action_parts_used_together`;
const STEP = {
  take: `${NS}:step.custom_repair_order_action_parts_used_take`,
  confirm: `${NS}:step.custom_repair_order_action_parts_used_confirm`,
  move: `${NS}:step.custom_repair_order_action_parts_used_move`,
};
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

const refusal = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    const e = error as TaskRefusedError & { cause?: { code?: string } };
    return `${String(e.code)} ${String(e.stepId)} ${String(e.cause?.code ?? '')} ${String((e.cause as Error | undefined)?.message ?? e.message)}`;
  }
  return 'not refused';
};

test(
  'ATOMIC-TASK S1: Parts used takes the parts and moves the order together, or does nothing',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'atomic-task',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(connection, pool, 'atomic-task', {
          member: { take: { when: 'move', moves: [MOVE] } },
        });
        const { app } = w;
        const gateway = app.runtime.operationGateway;
        const mediation = app.runtime.operationMediation;
        const where = async (recordId: string) =>
          (await w.world.read('custom_repair_order', recordId)).values[
            RO_STATE
          ];
        const revision = async (recordId: string) =>
          (await w.world.read('custom_repair_order', recordId)).revision;
        const steps = (recordId: string, rev: number) => [
          { stepId: STEP.take, input: { recordId } },
          { stepId: STEP.confirm, input: { recordId: null } },
          { stepId: STEP.move, input: { recordId, expectedRevision: rev } },
        ];
        const review = async (recordId: string) => {
          const rev = await revision(recordId);
          const s = steps(recordId, rev);
          const reviewed = await app.runtime.entry.run(MANAGER, (view) =>
            gateway.prepareTaskReview(
              view,
              mediation.issueInvocation(view, 'UI', COMPANY),
              ACTION,
              recordId,
              s,
            ),
          );
          return { steps: s, reviewed, recordId };
        };
        type Reviewed = Awaited<ReturnType<typeof review>>;
        const run = (r: Reviewed, key: string = randomUUID()) =>
          app.runtime.entry.run(MANAGER, (view) =>
            gateway.invokeTask(
              view,
              {
                schemaVersion: TASK_REQUEST_VERSION,
                actionId: ACTION,
                recordId: r.recordId,
                idempotencyKey: key,
                confirmationGrant: r.reviewed.grant,
                steps: r.steps,
              },
              mediation.issueInvocation(view, 'UI', COMPANY),
            ),
          );
        const counts = async (recordId: string) => {
          const slips = await w.slips(recordId);
          const consumed = await pool.query<{ n: string }>(
            `SELECT count(*)::text AS n FROM platform.inventory_document_grants
              WHERE source_record_id = ANY($1::uuid[]) AND consumed_at IS NOT NULL`,
            [slips.map((s) => s.id)],
          );
          const attempts = await pool.query<{ n: string }>(
            `SELECT count(*)::text AS n FROM platform.trust_action_invocations
              WHERE action_id = $1 AND outcome <> 'SUCCEEDED'`,
            [ACTION],
          );
          return {
            slips: slips.length,
            consumed: Number(consumed.rows[0]!.n),
            attempts: Number(attempts.rows[0]!.n),
          };
        };
        const hose = (name: string, qty = '2') =>
          w.order(name, [
            { description: 'Hydraulic hose', qty, item: w.item, price: '85' },
            { description: 'Labour', qty: '1.5', item: w.labour, price: '135' },
          ]);
        /** Nothing of a refused Task is kept (§12 S1 (b)). */
        const nothingKept = async (
          recordId: string,
          before: number,
          attemptsBefore: number,
        ) => {
          assert.equal(await w.onHand(), before, 'the van is unchanged');
          const after = await counts(recordId);
          assert.equal(after.slips, 0, 'no slip row');
          assert.equal(after.consumed, 0, 'no grant consumed');
          assert.equal(await where(recordId), state('open'), 'RP is Open');
          assert.equal(
            after.attempts,
            attemptsBefore + 1,
            'one non-accepted attempt',
          );
        };
        const addStock = async (quantity: string) => {
          const id = randomUUID();
          const at = new Date().toISOString();
          await w.world.create(
            'inventory_transaction',
            {
              actor_id: 'fixture',
              effective_at: at,
              recorded_at: at,
              reason_code: 'SETUP',
              reason_narrative: 'Top up',
              source_id: id,
              source_type: 'inventoryTransaction',
              state: `${NS}:option.inventory_transaction_state_draft`,
              type: `${NS}:option.inventory_transaction_type_adjustment`,
            },
            {},
            id,
          );
          await w.world.create(
            'inventory_transaction_line',
            {
              item_id: w.item,
              to_location_id: w.van,
              line_number: '1',
              quantity,
              unit_id: w.baseUnit,
            },
            { transaction: id },
          );
          w.succeeded(
            await w.world.invoke('inventory_transaction_post', {
              recordId: id,
              expectedRevision: 1,
            }),
          );
        };
        try {
          await t.test(
            '(a) Parts used with 2 hoses: van -2, the order at Parts used, one slip Taken',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-A1');
              const r = await review(rp.recordId);
              assert.deepEqual(
                r.reviewed.steps.map((s) => s.plan),
                ['take', 'run', 'run'],
              );
              const key = randomUUID();
              const done = await run(r, key);
              assert.equal(done.replayed, false);
              assert.equal(await w.onHand(), before - 2);
              assert.equal(await where(rp.recordId), state('parts_used'));
              const slips = await w.slips(rp.recordId);
              assert.deepEqual(
                slips.map((s) => s.state),
                [STATE.taken],
              );
              // Ids derive from the step key: every attempt drafts the same.
              assert.equal(
                slips[0]!.id,
                (
                  await import('../../packages/postgres-provider/src/linked-step-runner.js')
                ).uuidV5(
                  taskStepKey(key, STEP.take),
                  'northstar.line-stock-slip/v1',
                ),
              );
            },
          );

          await t.test(
            '(c) Retry with the same key after success replays: one movement set, one receipt',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-C1');
              const r = await review(rp.recordId);
              const key = randomUUID();
              await run(r, key);
              const again = await run(r, key);
              assert.equal(again.replayed, true);
              assert.equal(await w.onHand(), before - 2);
              const receipts = await pool.query<{ n: string }>(
                `SELECT count(*)::text AS n FROM platform.semantic_operation_receipts
                  WHERE action_id = $1 AND idempotency_key = $2`,
                [ACTION, key],
              );
              assert.equal(receipts.rows[0]!.n, '1');
            },
          );

          await t.test(
            '(k) the same key with another request refuses TASK_KEY_REUSED and changes nothing',
            async () => {
              const rp = await hose('RP-K1');
              const r = await review(rp.recordId);
              const key = randomUUID();
              await run(r, key);
              const before = await w.onHand();
              const other = await hose('RP-K2');
              const r2 = await review(other.recordId);
              assert.match(await refusal(run(r2, key)), /^TASK_KEY_REUSED /u);
              assert.equal(await w.onHand(), before);
              assert.equal(await where(other.recordId), state('open'));
            },
          );

          await t.test(
            '(b) stale revision: the order changed after the review; nothing is kept',
            async () => {
              const before = await w.onHand();
              const attempts = (await counts(randomUUID())).attempts;
              const rp = await hose('RP-B1');
              const r = await review(rp.recordId);
              w.succeeded(
                await w.world.invoke('custom_repair_order_update', {
                  recordId: rp.recordId,
                  expectedRevision: await revision(rp.recordId),
                  patch: { [fld('repair_order_name')]: 'RP-B1 edited' },
                }),
              );
              assert.notEqual(await refusal(run(r)), 'not refused');
              await nothingKept(rp.recordId, before, attempts);
            },
          );

          await t.test(
            '(b) not enough in the van at the issue (the middle step): nothing is kept',
            async () => {
              const before = await w.onHand();
              const attempts = (await counts(randomUUID())).attempts;
              const rp = await hose('RP-B2', String(before + 5));
              const r = await review(rp.recordId);
              const refused = await refusal(run(r));
              assert.match(
                refused,
                new RegExp(STEP.confirm.replace('.', '\\.')),
              );
              await nothingKept(rp.recordId, before, attempts);
            },
          );

          await t.test(
            '(b) the move permission is revoked between the review and the confirmation: nothing is kept',
            async () => {
              const before = await w.onHand();
              const attempts = (await counts(randomUUID())).attempts;
              const rp = await hose('RP-B3');
              const r = await review(rp.recordId);
              const permission = await app.runtime.entry.run(
                MANAGER,
                async (view) =>
                  parsePinnedOperationCatalog(
                    view.projections.operation.payload,
                  ).find((op) => op.operationId === MOVE)!.permissionId,
              );
              const revoked = await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at = statement_timestamp()
                  WHERE permission_id = $1 AND revoked_at IS NULL RETURNING role_id`,
                [permission],
              );
              assert.ok((revoked.rowCount ?? 0) > 0, 'a role held the move');
              try {
                assert.match(
                  await refusal(run(r)),
                  /SEMANTIC_OPERATION_POLICY_DENIED/u,
                );
              } finally {
                await pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                    WHERE permission_id = $1`,
                  [permission],
                );
              }
              await nothingKept(rp.recordId, before, attempts);
            },
          );

          await t.test(
            '(b) the order is archived after the review: nothing is kept',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-B4');
              const r = await review(rp.recordId);
              // A record with live lines cannot be archived: its lines first.
              for (const lineId of rp.lineIds) {
                const line = await w.world.read(
                  'custom_repair_order_lines',
                  lineId,
                );
                w.succeeded(
                  await w.world.invoke('custom_repair_order_lines_archive', {
                    recordId: lineId,
                    expectedRevision: line.revision,
                  }),
                );
              }
              w.succeeded(
                await w.world.invoke('custom_repair_order_archive', {
                  recordId: rp.recordId,
                  expectedRevision: await revision(rp.recordId),
                }),
              );
              assert.notEqual(await refusal(run(r)), 'not refused');
              assert.equal(await w.onHand(), before);
              assert.equal((await counts(rp.recordId)).slips, 0);
            },
          );

          await t.test(
            '(d) a refusal after the attest, then the cause fixed: Retry with the same key succeeds once',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-D1', String(before + 3));
              const r = await review(rp.recordId);
              const key = randomUUID();
              assert.match(await refusal(run(r, key)), /confirm/u);
              assert.equal(await w.onHand(), before);
              await addStock('5');
              const done = await run(r, key);
              assert.equal(done.replayed, false);
              assert.equal(await w.onHand(), before + 5 - (before + 3));
              assert.equal(await where(rp.recordId), state('parts_used'));
              assert.equal((await run(r, key)).replayed, true);
              assert.equal(await w.onHand(), 2);
            },
          );

          await t.test(
            '(e) a deadlock (40P01) between steps rolls everything back and retries once',
            async () => {
              await addStock('2');
              const before = await w.onHand();
              const rp = await hose('RP-E1');
              const r = await review(rp.recordId);
              let raised = 0;
              taskGatewayHooks.afterStep = async (stepId) => {
                if (stepId !== STEP.confirm || raised > 0) return;
                raised += 1;
                // The first attempt's issue already wrote: a retry that kept
                // it would take twice; the retry must start from nothing.
                throw Object.assign(new Error('deadlock detected'), {
                  code: '40P01',
                });
              };
              try {
                const done = await run(r);
                assert.equal(done.replayed, false);
              } finally {
                delete taskGatewayHooks.afterStep;
              }
              assert.equal(raised, 1);
              assert.equal(await w.onHand(), before - 2);
              assert.deepEqual(
                (await w.slips(rp.recordId)).map((x) => x.state),
                [STATE.taken],
              );
            },
          );

          await t.test(
            '(g) nothing to take: labour only, the move runs with no stock lock and no slip',
            async () => {
              const before = await w.onHand();
              const rp = await w.order('RP-G1', [
                {
                  description: 'Labour',
                  qty: '2',
                  item: w.labour,
                  price: '135',
                },
              ]);
              const r = await review(rp.recordId);
              assert.deepEqual(
                r.reviewed.steps.map((s) => s.plan),
                ['nothing', 'nothing', 'run'],
              );
              const done = await run(r);
              assert.deepEqual(
                done.steps.map((s) => s.skipped),
                [true, true, false],
              );
              assert.equal(await where(rp.recordId), state('parts_used'));
              assert.equal((await counts(rp.recordId)).slips, 0);
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            '(g) a slip already waiting from before: the Task confirms it, then moves',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-G2');
              lineStockTaskHooks.standaloneOnMove = true;
              try {
                w.succeeded(await w.take(rp.recordId));
              } finally {
                lineStockTaskHooks.standaloneOnMove = false;
              }
              const r = await review(rp.recordId);
              assert.equal(r.reviewed.steps[0]!.plan, 'adopt');
              await run(r);
              const slips = await w.slips(rp.recordId);
              assert.deepEqual(
                slips.map((s) => s.state),
                [STATE.taken],
              );
              assert.equal(await w.onHand(), before - 2);
              assert.equal(await where(rp.recordId), state('parts_used'));
            },
          );

          await t.test(
            '(h) Take or confirm alone on a take-on-move record is refused',
            async () => {
              const before = await w.onHand();
              const rp = await hose('RP-H1');
              const alone = await w.take(rp.recordId).then(
                (r) => `${r.outcome}`,
                (e: unknown) => String((e as Error).message),
              );
              assert.match(
                alone,
                /Use .*; it takes the parts and moves the record together\./u,
              );
              assert.equal((await counts(rp.recordId)).slips, 0);
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            '(i) two Tasks on the same stock: one commits, the other is refused whole',
            async () => {
              await addStock('10');
              const before = await w.onHand();
              const qty = String(Math.floor(before / 2) + 1);
              const a = await hose('RP-I1', qty);
              const b = await hose('RP-I2', qty);
              const [ra, rb] = [
                await review(a.recordId),
                await review(b.recordId),
              ];
              const settled = await Promise.allSettled([run(ra), run(rb)]);
              assert.equal(
                settled.filter((s) => s.status === 'fulfilled').length,
                1,
                'exactly one Task commits',
              );
              assert.equal(await w.onHand(), before - Number(qty));
              const states = [await where(a.recordId), await where(b.recordId)];
              assert.deepEqual(
                [...states].sort(),
                [state('open'), state('parts_used')].sort(),
              );
              const loser =
                states[0] === state('open') ? a.recordId : b.recordId;
              assert.equal((await counts(loser)).slips, 0);
            },
          );

          await t.test(
            '(j) the connection dies between steps: nothing is kept, and Retry succeeds once',
            async () => {
              await addStock('4');
              const before = await w.onHand();
              const rp = await hose('RP-J1');
              const r = await review(rp.recordId);
              const key = randomUUID();
              taskGatewayHooks.afterStep = async (stepId) => {
                if (stepId !== STEP.take) return;
                delete taskGatewayHooks.afterStep;
                await pool.query(
                  `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
                    WHERE state = 'idle in transaction' AND pid <> pg_backend_pid()
                      AND backend_xid IS NOT NULL`,
                );
              };
              try {
                assert.notEqual(await refusal(run(r, key)), 'not refused');
              } finally {
                delete taskGatewayHooks.afterStep;
              }
              assert.equal(await w.onHand(), before);
              assert.equal((await counts(rp.recordId)).slips, 0);
              assert.equal(await where(rp.recordId), state('open'));
              const done = await run(r, key);
              assert.equal(done.replayed, false);
              assert.equal(await w.onHand(), before - 2);
              assert.equal((await run(r, key)).replayed, true);
            },
          );

          await t.test(
            '(l) a step key already used outside the Task refuses TASK_STEP_ALREADY_COMMITTED',
            async () => {
              const rp = await w.order('RP-L1', [
                { description: 'Labour', qty: '1', item: w.labour, price: '1' },
              ]);
              const r = await review(rp.recordId);
              const key = randomUUID();
              // The move's step key, used on its own first.
              w.succeeded(
                await w.world.invoke(
                  'custom_repair_order_action_parts_used',
                  {
                    recordId: rp.recordId,
                    expectedRevision: await revision(rp.recordId),
                  },
                  { idempotencyKey: taskStepKey(key, STEP.move) },
                ),
              );
              assert.match(
                await refusal(run(r, key)),
                /TASK_STEP_ALREADY_COMMITTED/u,
              );
            },
          );

          await t.test(
            '(o) Retry after a commit answers Already done before any pre-check, even with a stale grant',
            async () => {
              const rp = await hose('RP-O1');
              const r = await review(rp.recordId);
              const key = randomUUID();
              await run(r, key);
              const before = await w.onHand();
              const stale = {
                ...r,
                reviewed: { ...r.reviewed, grant: 'stale.grant' },
              };
              const again = await run(stale, key);
              assert.equal(again.replayed, true);
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            '(p) a stock fact write no enlisted posting reported refuses the whole Task',
            async () => {
              await addStock('2');
              const before = await w.onHand();
              const attempts = (await counts(randomUUID())).attempts;
              const rp = await hose('RP-P1');
              const r = await review(rp.recordId);
              // After the issue posted, its report is withheld: the movement
              // rows PostgreSQL counted now belong to no enlisted posting.
              taskGatewayHooks.afterStep = async (stepId) => {
                if (stepId !== STEP.confirm) return;
                anyHeldTask()!.kernelWrites.clear();
              };
              try {
                assert.match(
                  await refusal(run(r)),
                  /TASK_FOREIGN_STOCK_WRITE/u,
                );
              } finally {
                delete taskGatewayHooks.afterStep;
              }
              await nothingKept(rp.recordId, before, attempts);
            },
          );

          await t.test(
            '(m, n) on a Task connection a stock lock is asserted, never taken; pg_locks sees a negative and a positive key',
            async () => {
              const ids = (item: string) => ({
                tenantId: app.runtime.identity.tenantId.toLowerCase(),
                environmentId: app.runtime.identity.environmentId.toLowerCase(),
                legalEntityId: COMPANY.toLowerCase(),
                itemId: item,
                locationId: w.van.toLowerCase(),
              });
              // Find one identity whose key is negative and one positive.
              let negative, positive;
              while (!negative || !positive) {
                const id = ids(randomUUID());
                const key = planStockIdentityLocks([id])[0]!.identityKey;
                if (key < 0) negative ??= id;
                else positive ??= id;
              }
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await acquireTaskStockLocks(client, [negative, positive]);
                const targets = planStockIdentityLocks([negative, positive]);
                await assertStockIdentityLocksHeld(
                  client,
                  targets,
                  new Set(targets.map((x) => x.identityKey)),
                );
                await assert.rejects(
                  acquireStockIdentityLocks(client, [ids(randomUUID())]),
                  /TASK_STOCK_NOT_PLANNED|check and confirm again/u,
                );
                // A savepoint after the locks cannot release them.
                await client.query('SAVEPOINT after_locks');
                await client.query('ROLLBACK TO SAVEPOINT after_locks');
                await assertStockIdentityLocksHeld(
                  client,
                  targets,
                  new Set(targets.map((x) => x.identityKey)),
                );
                await client.query('ROLLBACK');
              } finally {
                releaseTaskStockLocks(client);
                client.release();
              }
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
