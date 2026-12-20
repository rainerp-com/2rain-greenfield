// postgres-suite: postgres-169 (estimate 565 s)
/**
 * HOLD-EDIT-1 on PostgreSQL: an owner changes, through an ordinary reviewed
 * Customize change, how an existing record type holds stock. Publishing
 * moves no stock: a record keeps what it holds until its next move, and
 * that move follows the new rule; a request waiting for an approval across
 * the publish follows the rule in force when it is decided: approvals are
 * bound to the release, so one asked for or given before the publish no
 * longer lets the move run, and the move approved again follows the new
 * rule.
 *
 * The world: a repair order (a test case only, rule 17): Open -> Submit ->
 * Requested -> Start (needs an approval) -> Parts used, where Take works;
 * the Parts used move from Open also reaches it; Done (needs an approval)
 * -> Done. Before the change Parts used and Start hold, Cancel and Invoice
 * release, Submit and Done leave held stock as it is. The change: Submit
 * holds and Done releases. A second change, Start leaving held stock, is
 * then refused (review H2): the record still at Requested would reach Parts
 * used with nothing held, and the published binding remembers it may stand
 * there.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { ent, rel } from '../helpers/line-stock-fixture.js';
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
const START = op('repair_order_action_start');
const DONE = op('repair_order_action_done');
const CANCEL = op('repair_order_action_cancel');
const INVOICE = op('repair_order_action_invoice');
const START_DECIDER = `${NS}:permission.custom_repair_order_approve_start`;
const DONE_DECIDER = `${NS}:permission.custom_repair_order_approve_done`;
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
  "HOLD-EDIT-1: publishing a changed hold moves no stock; each record's next move, and a pending approval, follow the new rule",
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'hold-edit',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(connection, pool, 'hold-edit', {
          before: [
            {
              kind: 'extendLifecycle',
              entity: ent('repair_order'),
              states: [{ label: 'Requested', role: 'inProgress' }],
              transitions: [
                { label: 'Submit', from: 'Open', to: 'Requested' },
                { label: 'Start', from: 'Requested', to: 'Parts used' },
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
              action: 'Done',
            },
          ],
          hold: { on: [PARTS_USED, START], releaseOn: [CANCEL, INVOICE] },
          member: {
            take: { when: 'button', inStates: [state('parts_used')] },
            beforeApproval: {
              take: [state('parts_used')],
              hold: [PARTS_USED],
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
              [tenantId, environmentId, roleId, `he-${roleId.slice(0, 8)}`],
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
          const starter = await decider(START_DECIDER);
          const doner = await decider(DONE_DECIDER);
          const order = async (sku: string, qty: string) => {
            const item = await w.stockItem(sku, '10');
            return w.order(`JOB-${sku}`, [{ description: 'Hose', qty, item }]);
          };
          /** Request `operationId` on the record (before a decision). */
          const request = async (recordId: string, operationId: string) => {
            const expectedRevision = await revision(recordId);
            return view(async (v) =>
              approvals.request(v, await contextFor(managerId), {
                operationId,
                recordId,
                expectedRevision,
              }),
            );
          };
          const decide = async (
            principalId: string,
            recordId: string,
            operationId: string,
            approvalId: string,
          ) =>
            view(async (v) =>
              approvals.decide(v, await contextFor(principalId), {
                operationId,
                recordId,
                approvalId,
                decision: 'APPROVED',
              }),
            );

          // Before the change: Submit leaves held stock as it is (so a
          // record at Requested holds nothing), Done leaves it as it is.
          const waiting = await order('HE-1', '3');
          const held = await order('HE-2', '4');
          const pending = await order('HE-3', '6');
          const finished = await order('HE-4', '2');
          const early = await order('HE-6', '1');
          let pendingApproval = '';
          await t.test('before the change: the old rule', async () => {
            assert.equal(await move(waiting.recordId, 'submit'), 'succeeded');
            assert.deepEqual(await holds(waiting.recordId), []);
            assert.equal(await move(held.recordId, 'parts_used'), 'succeeded');
            assert.deepEqual(await holds(held.recordId), ['4']);
            assert.equal(
              await move(pending.recordId, 'parts_used'),
              'succeeded',
            );
            assert.deepEqual(await holds(pending.recordId), ['6']);
            // A Done request waits across the publish.
            pendingApproval = await request(pending.recordId, DONE);
            // Done kept the hold under the old rule.
            assert.equal(
              await move(finished.recordId, 'parts_used'),
              'succeeded',
            );
            const approval = await request(finished.recordId, DONE);
            assert.equal(
              await decide(doner, finished.recordId, DONE, approval),
              'decided',
            );
            assert.equal(await move(finished.recordId, 'done'), 'succeeded');
            assert.deepEqual(await holds(finished.recordId), ['2']);
            // Done approved before the publish, not yet moved.
            assert.equal(await move(early.recordId, 'parts_used'), 'succeeded');
            const given = await request(early.recordId, DONE);
            assert.equal(
              await decide(doner, early.recordId, DONE, given),
              'decided',
            );
            assert.deepEqual(await holds(early.recordId), ['1']);
          });

          await t.test(
            'publishing the change holds and releases nothing',
            async () => {
              const drafted = await w.ship({
                kind: 'extendLifecycle',
                entity: ent('repair_order'),
                states: [],
                transitions: [],
                stock: {
                  lines: rel('repair_order_lines_parent'),
                  moves: [
                    { action: 'Submit', does: 'holds' },
                    { action: 'Done', does: 'releases' },
                  ],
                  beforeApproval: {
                    take: ['Parts used'],
                    hold: ['Parts used', 'Submit'],
                  },
                },
              });
              assert.equal(drafted.status, 'drafted');
              // Submit now holds, but the record that passed it before the
              // change still holds nothing; Done now releases, but the
              // record already at Done still holds.
              assert.deepEqual(await holds(waiting.recordId), []);
              assert.deepEqual(await holds(held.recordId), ['4']);
              assert.deepEqual(await holds(pending.recordId), ['6']);
              assert.deepEqual(await holds(finished.recordId), ['2']);
              assert.deepEqual(await holds(early.recordId), ['1']);
              for (const r of [waiting, held, pending, finished, early])
                assert.deepEqual(await released(r.recordId), []);
            },
          );

          await t.test(
            'review H2: a second publish that would let the record still at Requested take with nothing held is refused, naming it',
            async () => {
              // After the first publish Submit holds, so a new record
              // reaches Requested holding; the record that passed Submit
              // before it still stands there holding nothing, and the
              // published binding remembers that.
              const refused = await w.opened.service.draft(
                {
                  kind: 'extendLifecycle',
                  entity: ent('repair_order'),
                  states: [],
                  transitions: [],
                  stock: {
                    lines: rel('repair_order_lines_parent'),
                    moves: [{ action: 'Start', does: 'leaves' }],
                  },
                },
                'visualBuilder',
              );
              assert.notEqual(refused.status, 'drafted');
              assert.match(
                JSON.stringify(refused),
                /A Repair order already at Requested may hold nothing there under the rule in force today or an earlier one/u,
              );
              assert.deepEqual(await holds(waiting.recordId), []);
            },
          );

          await t.test(
            "each record's next move follows the new rule",
            async () => {
              // A new record: Submit holds now.
              const fresh = await order('HE-5', '5');
              assert.equal(await move(fresh.recordId, 'submit'), 'succeeded');
              assert.deepEqual(await holds(fresh.recordId), ['5']);
              // The record waiting at Requested holds at Start, as before.
              const approval = await request(waiting.recordId, START);
              assert.equal(
                await decide(starter, waiting.recordId, START, approval),
                'decided',
              );
              assert.equal(await move(waiting.recordId, 'start'), 'succeeded');
              assert.deepEqual(await holds(waiting.recordId), ['3']);
              // Done releases now.
              const done = await request(held.recordId, DONE);
              assert.equal(
                await decide(doner, held.recordId, DONE, done),
                'decided',
              );
              assert.equal(await move(held.recordId, 'done'), 'succeeded');
              assert.deepEqual(await holds(held.recordId), []);
              assert.deepEqual(await released(held.recordId), [
                'Released when the record moved',
              ]);
              // The record that reached Done before the change keeps its
              // hold until its next move (Invoice releases, as before).
              assert.equal(
                await move(finished.recordId, 'invoice'),
                'succeeded',
              );
              assert.deepEqual(await holds(finished.recordId), []);
            },
          );

          await t.test(
            'an approval asked for or given before the publish does not carry over: the move is approved again and follows the new rule',
            async () => {
              assert.ok(pendingApproval);
              // A request made before the publish and approved after it is
              // stale (approvals are bound to the release): nothing moves.
              assert.equal(
                await decide(doner, pending.recordId, DONE, pendingApproval),
                'stale',
              );
              assert.deepEqual(await holds(pending.recordId), ['6']);
              // An approval given before the publish no longer lets Done run.
              assert.notEqual(await move(early.recordId, 'done'), 'succeeded');
              assert.deepEqual(await holds(early.recordId), ['1']);
              // Asked and approved again, Done runs under the new rule.
              for (const [r, qty] of [
                [pending, '6'],
                [early, '1'],
              ] as const) {
                const again = await request(r.recordId, DONE);
                assert.equal(
                  await decide(doner, r.recordId, DONE, again),
                  'decided',
                );
                assert.deepEqual(await holds(r.recordId), [qty]);
                assert.equal(await move(r.recordId, 'done'), 'succeeded');
                assert.deepEqual(await holds(r.recordId), []);
                assert.deepEqual(await released(r.recordId), [
                  'Released when the record moved',
                ]);
              }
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
