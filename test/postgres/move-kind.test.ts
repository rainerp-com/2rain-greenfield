// postgres-suite: postgres-112 (estimate 240 s)
/**
 * MOVE-KIND-1 on PostgreSQL: an owner says, through an ordinary reviewed
 * Customize change, that an existing lifecycle move cancels the record.
 * From then on that move always releases the record's stock hold, although
 * its step has a way back into a step where Take works (Withdrawn ->
 * Revive -> Parts used), and declining a request for it never releases.
 * A record already in flight keeps what it holds until its next move.
 *
 * The world: a repair order (a test case only, rule 17) whose Start and
 * Withdraw moves need a staff approval; Submit, Parts used and Revive hold;
 * Cancel and Invoice release. Withdraw starts with no declared meaning.
 *
 * Claims with an expected-red control (test/evidence/MOVE-KIND-1.
 * expected-red.json): a cancelling move releases the hold; a declined
 * request for it keeps the hold.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { ent } from '../helpers/line-stock-fixture.js';
import { MANAGER, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const op = (local: string) => `${NS}:operation.custom_${local}`;
const state = (local: string) => `${NS}:state.custom_repair_order_${local}`;
const RESERVATION = `${NS}:entity.reservation`;
const rf = (name: string) => `${NS}:field.reservation_${name}`;
const PARTS_USED = op('repair_order_action_parts_used');
const SUBMIT = op('repair_order_action_submit');
const START = op('repair_order_action_start');
const WITHDRAW = op('repair_order_action_withdraw');
const REVIVE = op('repair_order_action_revive');
const CANCEL = op('repair_order_action_cancel');
const INVOICE = op('repair_order_action_invoice');
const START_DECIDER = `${NS}:permission.custom_repair_order_approve_start`;
const WITHDRAW_DECIDER = `${NS}:permission.custom_repair_order_approve_withdraw`;
const ACTIVE = `${NS}:option.reservation_state_active`;
const RELEASED = `${NS}:option.reservation_state_released`;

const outcome = async (run: () => Promise<unknown>) => {
  try {
    const r = (await run()) as {
      outcome?: string;
      error?: { code?: string; message?: string };
    };
    return r.outcome === 'succeeded'
      ? 'succeeded'
      : `${String(r.error?.code ?? r.outcome)}: ${String(r.error?.message ?? '')}`;
  } catch (error) {
    const e = error as { code?: string; message?: string };
    return `${String(e.code)}: ${String(e.message)}`;
  }
};

test(
  'MOVE-KIND-1: a move the owner marks as cancelling always releases the hold, and a declined request for it never does',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'move-kind',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(connection, pool, 'move-kind', {
          before: [
            {
              kind: 'extendLifecycle',
              entity: ent('repair_order'),
              states: [
                { label: 'Requested', role: 'inProgress' },
                { label: 'Withdrawn', role: 'blocked' },
              ],
              transitions: [
                { label: 'Submit', from: 'Open', to: 'Requested' },
                { label: 'Start', from: 'Requested', to: 'Parts used' },
                { label: 'Withdraw', from: 'Requested', to: 'Withdrawn' },
                { label: 'Revive', from: 'Withdrawn', to: 'Parts used' },
              ],
            },
            {
              kind: 'requireApproval',
              entity: ent('repair_order'),
              action: 'Start',
            },
            {
              kind: 'requireApproval',
              entity: ent('repair_order'),
              action: 'Withdraw',
            },
          ],
          hold: {
            on: [PARTS_USED, SUBMIT, REVIVE],
            releaseOn: [CANCEL, INVOICE],
          },
          member: {
            take: { when: 'button', inStates: [state('parts_used')] },
            beforeApproval: {
              take: [state('parts_used')],
              hold: [PARTS_USED, SUBMIT],
            },
          },
        });
        const runtimePool = new pg.Pool({
          ...connection,
          max: 4,
          user: 'north_star_runtime',
        });
        try {
          const view = <T>(run: (v: RequestRuntimeView) => Promise<T>) =>
            w.app.runtime.entry.run(MANAGER, run);
          const [tenantId, environmentId, managerId] = await view(async (v) => [
            v.tenantId,
            v.environmentId,
            v.principalId,
          ]);
          const contextFor = (principalId: string) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId,
              environmentId,
              principalId,
            })).enter({});
          /** A principal holding one decider grant in this company. */
          const decider = async (permission: string) => {
            const principalId = randomUUID();
            const roleId = randomUUID();
            await pool.query(
              `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, $3, $4)`,
              [tenantId, environmentId, roleId, `mk-${roleId.slice(0, 8)}`],
            );
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
               VALUES ($1, $2, $3, $4, $5)`,
              [
                tenantId,
                environmentId,
                roleId,
                permission,
                ent('repair_order'),
              ],
            );
            await pool.query(
              `INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
               VALUES ($1, $2, $3, $4, $5, $6)`,
              [
                tenantId,
                environmentId,
                randomUUID(),
                principalId,
                roleId,
                COMPANY,
              ],
            );
            return principalId;
          };
          const approvals = new PostgresMoveApprovalService(runtimePool);
          const revision = async (recordId: string) =>
            (await w.world.read('custom_repair_order', recordId)).revision;
          /** Request `operationId` on the record and decide it. */
          const requestAndDecide = async (
            principalId: string,
            recordId: string,
            operationId: string,
            decision: 'APPROVED' | 'DECLINED',
          ) => {
            const expectedRevision = await revision(recordId);
            const approvalId = await view(async (v) =>
              approvals.request(v, await contextFor(managerId), {
                operationId,
                recordId,
                expectedRevision,
              }),
            );
            return view(async (v) =>
              approvals.decide(v, await contextFor(principalId), {
                operationId,
                recordId,
                approvalId,
                decision,
              }),
            );
          };
          const move = async (recordId: string, local: string) =>
            outcome(async () =>
              w.world.invoke(`custom_repair_order_action_${local}`, {
                recordId,
                expectedRevision: await revision(recordId),
              }),
            );
          const rowsOf = async (recordId: string, stateId: string) =>
            (
              await pool.query<{ quantity: string; reason: string | null }>(
                `SELECT trim_scale(${w.column(RESERVATION, rf('quantity'))})::text AS quantity,
                        ${w.column(RESERVATION, rf('reason'))} AS reason
                   FROM ${w.table(RESERVATION)}
                  WHERE ${w.column(RESERVATION, rf('held_for_record'))} = $1
                    AND ${w.column(RESERVATION, rf('state'))} = $2
                  ORDER BY ${w.column(RESERVATION, rf('number'))}`,
                [recordId, stateId],
              )
            ).rows;
          const holds = async (recordId: string) =>
            (await rowsOf(recordId, ACTIVE)).map((r) => r.quantity);
          const released = async (recordId: string) =>
            (await rowsOf(recordId, RELEASED)).map((r) => r.reason);
          const withdrawer = await decider(WITHDRAW_DECIDER);
          const starter = await decider(START_DECIDER);
          const order = async (sku: string, qty: string) => {
            const item = await w.stockItem(sku, '10');
            return w.order(`JOB-${sku}`, [{ description: 'Hose', qty, item }]);
          };

          // Before the owner says what Withdraw means: it is an ordinary
          // move. Its step leads on (Revive) to Parts used, so a declined
          // Withdraw at Requested released the hold (the boundary
          // APPROVAL-COMPOSES-1 left open), and an approved Withdraw kept it.
          const before = await order('MK-1', '4');
          const flight = await order('MK-2', '5');
          await t.test(
            'unmarked: a declined Withdraw releases and an approved Withdraw keeps the hold',
            async () => {
              assert.equal(await move(before.recordId, 'submit'), 'succeeded');
              assert.deepEqual(await holds(before.recordId), ['4']);
              assert.equal(
                await requestAndDecide(
                  withdrawer,
                  before.recordId,
                  WITHDRAW,
                  'DECLINED',
                ),
                'decided',
              );
              assert.deepEqual(await holds(before.recordId), []);
              assert.deepEqual(await released(before.recordId), [
                'Released when the approval was declined',
              ]);
              assert.equal(await move(flight.recordId, 'submit'), 'succeeded');
              assert.equal(
                await requestAndDecide(
                  withdrawer,
                  flight.recordId,
                  WITHDRAW,
                  'APPROVED',
                ),
                'decided',
              );
              assert.equal(
                await move(flight.recordId, 'withdraw'),
                'succeeded',
              );
              assert.deepEqual(await holds(flight.recordId), ['5']);
            },
          );

          // Review: a Withdraw request made before the publish and decided
          // after it reads the release current at the decision.
          const pending = await order('MK-6', '6');
          let pendingApproval = '';
          await t.test(
            'the owner marks Withdraw as cancelling the record through a reviewed change',
            async () => {
              assert.equal(await move(pending.recordId, 'submit'), 'succeeded');
              assert.deepEqual(await holds(pending.recordId), ['6']);
              const expectedRevision = await revision(pending.recordId);
              pendingApproval = await view(async (v) =>
                approvals.request(v, await contextFor(managerId), {
                  operationId: WITHDRAW,
                  recordId: pending.recordId,
                  expectedRevision,
                }),
              );
              const drafted = await w.ship({
                kind: 'extendLifecycle',
                entity: ent('repair_order'),
                states: [],
                transitions: [],
                meanings: [{ action: 'Withdraw', cancels: true }],
              });
              assert.equal(drafted.status, 'drafted');
              // A record already in flight keeps what it holds until its
              // next move; Revive (a declared hold move) tops up nothing.
              assert.deepEqual(await holds(flight.recordId), ['5']);
              assert.equal(await move(flight.recordId, 'revive'), 'succeeded');
              assert.deepEqual(await holds(flight.recordId), ['5']);
            },
          );

          await t.test(
            'a Withdraw request pending across the publish, declined after it, keeps the hold',
            async () => {
              assert.ok(pendingApproval);
              assert.equal(
                await view(async (v) =>
                  approvals.decide(v, await contextFor(withdrawer), {
                    operationId: WITHDRAW,
                    recordId: pending.recordId,
                    approvalId: pendingApproval,
                    decision: 'DECLINED',
                  }),
                ),
                'decided',
              );
              assert.deepEqual(await holds(pending.recordId), ['6']);
              assert.deepEqual(await released(pending.recordId), []);
            },
          );

          const kept = await order('MK-3', '3');
          await t.test(
            'marked: a declined Withdraw keeps the hold while the record waits at Requested',
            async () => {
              assert.equal(await move(kept.recordId, 'submit'), 'succeeded');
              assert.deepEqual(await holds(kept.recordId), ['3']);
              assert.equal(
                await requestAndDecide(
                  withdrawer,
                  kept.recordId,
                  WITHDRAW,
                  'DECLINED',
                ),
                'decided',
              );
              assert.deepEqual(await holds(kept.recordId), ['3']);
              assert.deepEqual(await released(kept.recordId), []);
            },
          );

          const job = await order('MK-5', '3');
          await t.test(
            'marked: an approved Withdraw releases although Revive leads back to Parts used, and only Revive holds again',
            async () => {
              assert.equal(await move(job.recordId, 'submit'), 'succeeded');
              assert.deepEqual(await holds(job.recordId), ['3']);
              assert.equal(
                await requestAndDecide(
                  withdrawer,
                  job.recordId,
                  WITHDRAW,
                  'APPROVED',
                ),
                'decided',
              );
              assert.equal(await move(job.recordId, 'withdraw'), 'succeeded');
              assert.deepEqual(await holds(job.recordId), []);
              assert.deepEqual(await released(job.recordId), [
                'Released when the record moved',
              ]);
              assert.equal(await move(job.recordId, 'revive'), 'succeeded');
              assert.deepEqual(await holds(job.recordId), ['3']);
            },
          );

          const other = await order('MK-4', '2');
          await t.test(
            'a declined Start (on toward Parts used) still releases at Requested',
            async () => {
              assert.equal(await move(other.recordId, 'submit'), 'succeeded');
              assert.deepEqual(await holds(other.recordId), ['2']);
              assert.equal(
                await requestAndDecide(
                  starter,
                  other.recordId,
                  START,
                  'DECLINED',
                ),
                'decided',
              );
              assert.deepEqual(await holds(other.recordId), []);
              assert.deepEqual(await released(other.recordId), [
                'Released when the approval was declined',
              ]);
            },
          );
        } finally {
          await runtimePool.end();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
