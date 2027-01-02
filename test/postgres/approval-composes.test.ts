// postgres-suite: postgres-322 (estimate 292 s)
/**
 * APPROVAL-COMPOSES-1 on PostgreSQL: a repair order an owner built in
 * Customize, whose "Parts used" move needs a staff approval, also takes,
 * holds and puts back stock through the same "Lines take stock" change. The
 * approval gates the generic move: the move's own transaction consumes the
 * decision, places the hold and checks "nothing waiting" under the record's
 * row lock. Take works only in the steps the owner chose (Parts used, Done),
 * so an unapproved record never takes, and while a slip waits the record
 * cannot leave those steps. A repair order is a test case only (rule 17).
 *
 * Claims with an expected-red control (test/evidence/APPROVAL-COMPOSES-1.
 * expected-red.json): an unapproved record cannot take stock; a replayed
 * approved move holds once; a revoked approver's decision moves and holds
 * nothing; the record cannot leave the take steps while a slip waits.
 * Review fixes: a rejected record (a move out of the take steps that does
 * not hold) releases its hold in the move's own transaction; Put back waits
 * for the take steps too. The owner allowed one hold before the approval,
 * by name (Submit), so the rejected record has something to release.
 *
 * Review round 4 (rules A-C): the owner declares every move that holds
 * (Parts used, Submit, Resubmit) and every move that releases (Cancel,
 * Invoice, Reopen, Reject); nothing else does, except a declined approval,
 * which releases the record's live hold at its waiting step, and the
 * approved move after it, which holds again only for that record.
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
const DECIDER = `${NS}:permission.custom_repair_order_approve_parts_used`;
const START_DECIDER = `${NS}:permission.custom_repair_order_approve_start`;
const PARTS_USED = op('repair_order_action_parts_used');
const START = op('repair_order_action_start');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = op('repair_order_lines_stock_return_put_back');
const SUBMIT = op('repair_order_action_submit');
const RESUBMIT = op('repair_order_action_resubmit');
const FINISH = op('repair_order_action_finish');
const FINISH_DECIDER = `${NS}:permission.custom_repair_order_approve_finish`;
const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
const CANCEL = op('repair_order_action_cancel');
const INVOICE = op('repair_order_action_invoice');
const REOPEN = op('repair_order_action_reopen');
const REJECT = op('repair_order_action_reject');
const CANCEL_REQUEST = op('repair_order_action_cancel_request');
const RESTORE = op('repair_order_action_restore');
const CANCEL_DECIDER = `${NS}:permission.custom_repair_order_approve_cancel_request`;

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
  'APPROVAL-COMPOSES-1: an owner-built record with a staff approval takes, holds and puts back stock only after the approval',
  { timeout: 1_500_000 },
  async (t) => {
    await withEphemeralPostgres(
      'approval-composes',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'approval-composes',
          {
            before: [
              {
                kind: 'extendLifecycle',
                entity: ent('repair_order'),
                states: [
                  { label: 'Requested', role: 'inProgress' },
                  { label: 'Rejected', role: 'blocked' },
                  { label: 'Checked', role: 'inProgress' },
                  { label: 'Stopped', role: 'blocked' },
                ],
                transitions: [
                  { label: 'Submit', from: 'Open', to: 'Requested' },
                  { label: 'Reject', from: 'Requested', to: 'Rejected' },
                  { label: 'Start', from: 'Requested', to: 'Parts used' },
                  // Review round 4 (rule B(i)): Reject releases, so the way
                  // back into the take steps through Resubmit and Start must
                  // pass a hold after it; the owner declares Resubmit as a
                  // hold move and names it before the approval (rule B(ii)).
                  { label: 'Resubmit', from: 'Rejected', to: 'Requested' },
                  // Ruling 3: a step past the approval that is not a take
                  // step, left by a move that needs a second approval.
                  { label: 'Check', from: 'Parts used', to: 'Checked' },
                  { label: 'Finish', from: 'Checked', to: 'Done' },
                  // Review round 5 ruling 3: a release that needs its own
                  // approval, into a step with a way back (Restore).
                  {
                    label: 'Cancel request',
                    from: 'Requested',
                    to: 'Stopped',
                  },
                  { label: 'Restore', from: 'Stopped', to: 'Requested' },
                ],
              },
              // TAKEN-LINE-1: a line's own step, which changes no quantity.
              {
                kind: 'declareLifecycle',
                entity: ent('repair_order_lines'),
                initial: 'To check',
                states: [
                  { label: 'To check' },
                  { label: 'Looked at', role: 'success' },
                ],
                transitions: [
                  { label: 'Look at', from: 'To check', to: 'Looked at' },
                ],
              },
              {
                kind: 'requireApproval',
                entity: ent('repair_order'),
                action: 'Parts used',
              },
              {
                kind: 'requireApproval',
                entity: ent('repair_order'),
                action: 'Start',
              },
              {
                kind: 'requireApproval',
                entity: ent('repair_order'),
                action: 'Finish',
              },
              {
                kind: 'requireApproval',
                entity: ent('repair_order'),
                action: 'Cancel request',
              },
            ],
            hold: {
              on: [PARTS_USED, SUBMIT, RESUBMIT, RESTORE],
              releaseOn: [CANCEL, INVOICE, REOPEN, REJECT, CANCEL_REQUEST],
            },
            member: {
              take: {
                when: 'button',
                inStates: [state('parts_used'), state('done')],
              },
              beforeApproval: { hold: [SUBMIT, RESUBMIT] },
            },
          },
        );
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
          /** A principal holding the decider grant in this company. */
          const decider = async (
            principalId: string = randomUUID(),
            permission: string = DECIDER,
          ) => {
            const roleId = randomUUID();
            await pool.query(
              `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, $3, $4)`,
              [tenantId, environmentId, roleId, `ac-${roleId.slice(0, 8)}`],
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
            return { principalId, roleId };
          };
          const approvals = new PostgresMoveApprovalService(runtimePool);
          const request = (
            recordId: string,
            revision: number,
            operationId: string = PARTS_USED,
          ) =>
            view(async (v) =>
              approvals.request(v, await contextFor(managerId), {
                operationId,
                recordId,
                expectedRevision: revision,
              }),
            );
          const decide = (
            principalId: string,
            recordId: string,
            approvalId: string,
            decision: 'APPROVED' | 'DECLINED' = 'APPROVED',
            operationId: string = PARTS_USED,
          ) =>
            view(async (v) =>
              approvals.decide(v, await contextFor(principalId), {
                operationId,
                recordId,
                approvalId,
                decision,
              }),
            );
          const move = (
            recordId: string,
            local: string,
            revision: number,
            idempotencyKey?: string,
          ) =>
            outcome(() =>
              w.world.invoke(
                `custom_repair_order_action_${local}`,
                { recordId, expectedRevision: revision },
                idempotencyKey ? { idempotencyKey } : {},
              ),
            );
          const holds = async (recordId: string) =>
            (
              await pool.query<{ quantity: string; state: string }>(
                `SELECT trim_scale(${w.column(RESERVATION, rf('quantity'))})::text AS quantity,
                        ${w.column(RESERVATION, rf('state'))} AS state
                   FROM ${w.table(RESERVATION)}
                  WHERE ${w.column(RESERVATION, rf('held_for_record'))} = $1
                    AND ${w.column(RESERVATION, rf('state'))} = $2`,
                [recordId, `${NS}:option.reservation_state_active`],
              )
            ).rows.map((r) => r.quantity);
          const revision = async (recordId: string) =>
            (await w.world.read('custom_repair_order', recordId)).revision;
          /** The released holds of one record: reason and transition rows. */
          const released = async (recordId: string) =>
            Promise.all(
              (
                await pool.query<{ id: string; reason: string }>(
                  `SELECT record_id::text AS id,
                          ${w.column(RESERVATION, rf('reason'))} AS reason
                     FROM ${w.table(RESERVATION)}
                    WHERE ${w.column(RESERVATION, rf('held_for_record'))} = $1
                      AND ${w.column(RESERVATION, rf('state'))} = $2
                    ORDER BY ${w.column(RESERVATION, rf('number'))}`,
                  [recordId, `${NS}:option.reservation_state_released`],
                )
              ).rows.map(async (r) => ({
                reason: r.reason,
                transitions: (
                  await pool.query<{ from_state: string; to_state: string }>(
                    `SELECT from_state, to_state FROM platform.record_creation_occurrences
                      WHERE record_id = $1 AND kind = 'transitioned'
                      ORDER BY occurrence_id`,
                    [r.id],
                  )
                ).rows.map((t) => [t.from_state, t.to_state]),
              })),
            );
          const ACTIVE_TO_RELEASED = [
            `${NS}:option.reservation_state_active`,
            `${NS}:option.reservation_state_released`,
          ];

          assert.equal(await w.onHand(), 10);
          const job = await w.order('JOB-1', [
            { description: 'Hose', qty: '6', item: w.item },
          ]);

          await t.test(
            'an unapproved record cannot take stock, and its approved move neither moves nor holds without a decision',
            async () => {
              assert.match(
                await outcome(() => w.take(job.recordId)),
                /LINE_STOCK_DRAFT_REFUSED: Parts can be taken only while the Repair order is Parts used or Done\./u,
              );
              assert.deepEqual(await w.slips(job.recordId), []);
              assert.match(
                await move(job.recordId, 'parts_used', 1),
                new RegExp(`^${REQUIRED}`, 'u'),
              );
              assert.deepEqual(await holds(job.recordId), []);
              assert.equal(await w.onHand(), 10);
            },
          );

          await t.test(
            'with a decision the move holds once, and a replay of the same move holds nothing more',
            async () => {
              const { principalId } = await decider();
              const approval = await request(job.recordId, 1);
              assert.equal(
                await decide(principalId, job.recordId, approval),
                'decided',
              );
              const key = randomUUID();
              assert.equal(
                await move(job.recordId, 'parts_used', 1, key),
                'succeeded',
              );
              assert.deepEqual(await holds(job.recordId), ['6']);
              // The same request again is answered from its receipt.
              assert.equal(
                await move(job.recordId, 'parts_used', 1, key),
                'succeeded',
              );
              assert.deepEqual(await holds(job.recordId), ['6']);
              assert.equal(await revision(job.recordId), 2);
            },
          );

          await t.test(
            'after the approval Take prepares a slip; while it waits the record cannot leave the take steps',
            async () => {
              w.succeeded(await w.take(job.recordId));
              const [slip] = await w.slips(job.recordId);
              assert.ok(slip);
              // The hold lasts until the slip is posted: preparing relieves
              // nothing (CUSTOM-RESERVATION-SOURCE-1 ruling).
              assert.deepEqual(await holds(job.recordId), ['6']);
              // Done is a take step: allowed while the slip waits.
              assert.equal(await move(job.recordId, 'done', 2), 'succeeded');
              // Invoice leaves the take steps: refused while the slip waits.
              assert.match(
                await move(job.recordId, 'invoice', 3),
                /LINE_STOCK_SLIP_WAITING: Parts slip .+ is waiting\. Take or discard it before this move\./u,
              );
              w.succeeded(await w.post(await w.review(slip.id)));
              assert.equal(await w.onHand(), 4);
              // The posting relieved the hold by what it took.
              assert.deepEqual(await holds(job.recordId), []);
              // Ruling (b): Done still holds, so what is put back is held
              // for the record again, and Put back says so.
              const putBack = (await w.world.invoke(PUT_BACK, {
                recordId: slip.id,
              })) as {
                outcome: string;
                readBack?: { recordId: string; revision: number } | null;
                capabilityResult?: { holdNotice?: string };
              };
              const back = w.succeeded(putBack);
              assert.equal(
                putBack.capabilityResult?.holdNotice,
                `When ${slip.name} is put back, the parts that come back are held for this record again while it still needs them.`,
              );
              assert.deepEqual(await holds(job.recordId), []);
              w.succeeded(
                await w.post(await w.review(back.recordId, RETURN), RETURN),
              );
              assert.equal(await w.onHand(), 10);
              assert.deepEqual(await holds(job.recordId), ['6']);
              // Nobody else can use them: Take again, post, relieved again.
              w.succeeded(await w.take(job.recordId));
              const again = (await w.slips(job.recordId)).find(
                (s) => s.id !== slip.id,
              )!;
              w.succeeded(await w.post(await w.review(again.id)));
              assert.equal(await w.onHand(), 4);
              assert.deepEqual(await holds(job.recordId), []);
              assert.equal(await move(job.recordId, 'invoice', 3), 'succeeded');
              // Put back returns stock, so it waits for the take steps too.
              assert.match(
                await outcome(() =>
                  w.world.invoke(PUT_BACK, { recordId: again.id }),
                ),
                /LINE_STOCK_DRAFT_REFUSED: Parts can be put back only while the Repair order is Parts used or Done\./u,
              );
              assert.equal(await w.onHand(), 4);
            },
          );

          await t.test(
            "a revoked approver's decision moves nothing and holds nothing",
            async () => {
              const second = await w.order('JOB-2', [
                { description: 'Valve', qty: '2', item: w.item },
              ]);
              const before = await w.onHand();
              const revoked = await decider();
              const approval = await request(second.recordId, 1);
              assert.equal(
                await decide(revoked.principalId, second.recordId, approval),
                'decided',
              );
              await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
                  WHERE role_id = $1`,
                [revoked.roleId],
              );
              assert.match(
                await move(second.recordId, 'parts_used', 1),
                new RegExp(`^${REQUIRED}`, 'u'),
              );
              assert.deepEqual(await holds(second.recordId), []);
              assert.match(
                await outcome(() => w.take(second.recordId)),
                /LINE_STOCK_DRAFT_REFUSED/u,
              );
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'a rejected record releases its hold in the Reject move itself',
            async () => {
              const rejected = await w.order('JOB-R', [
                { description: 'Belt', qty: '3', item: w.item },
              ]);
              const before = await w.onHand();
              // Submit holds before the approval: the owner allowed it by name.
              assert.equal(
                await move(rejected.recordId, 'submit', 1),
                'succeeded',
              );
              assert.deepEqual(await holds(rejected.recordId), ['3']);
              // Requested is not a take step: the hold cannot be used up here.
              assert.match(
                await outcome(() => w.take(rejected.recordId)),
                /LINE_STOCK_DRAFT_REFUSED: Parts can be taken only while the Repair order is Parts used or Done\./u,
              );
              assert.equal(
                await move(rejected.recordId, 'reject', 2),
                'succeeded',
              );
              assert.deepEqual(await holds(rejected.recordId), []);
              // Exactly one release, with exactly one transition row.
              assert.deepEqual(await released(rejected.recordId), [
                {
                  reason: 'Released when the record moved',
                  transitions: [ACTIVE_TO_RELEASED],
                },
              ]);
              assert.equal(await revision(rejected.recordId), 3);
              // Rule A: Resubmit holds because the owner declared it (and
              // named it before the approval), once, for what is missing.
              assert.equal(
                await move(rejected.recordId, 'resubmit', 3),
                'succeeded',
              );
              assert.deepEqual(await holds(rejected.recordId), ['3']);
              // Rule A: Reject releases because it was declared; it writes
              // one more release with its own transition row.
              assert.equal(
                await move(rejected.recordId, 'reject', 4),
                'succeeded',
              );
              assert.deepEqual(await holds(rejected.recordId), []);
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'ruling (c): a declined approval releases the hold placed before it, in the decision itself',
            async () => {
              const declined = await w.order('JOB-D', [
                { description: 'Strap', qty: '2', item: w.item },
              ]);
              const before = await w.onHand();
              assert.equal(
                await move(declined.recordId, 'submit', 1),
                'succeeded',
              );
              assert.deepEqual(await holds(declined.recordId), ['2']);
              const approval = await request(declined.recordId, 2, START);
              const other = await decider(undefined, START_DECIDER);
              assert.equal(
                await decide(
                  other.principalId,
                  declined.recordId,
                  approval,
                  'DECLINED',
                  START,
                ),
                'decided',
              );
              // Nobody pressed Reject: the decision released the hold. A
              // decision is not a governed write, so it names no transition
              // occurrence (listed in the record as a follow-up).
              assert.deepEqual(await holds(declined.recordId), []);
              assert.deepEqual(await released(declined.recordId), [
                {
                  reason: 'Released when the approval was declined',
                  transitions: [],
                },
              ]);
              // The record stays where it was, and its Start still needs a
              // decision.
              assert.equal(await revision(declined.recordId), 2);
              assert.match(
                await move(declined.recordId, 'start', 2),
                new RegExp(`^${REQUIRED}`, 'u'),
              );
              // Ruling 3: approved later, the approved move holds again.
              const again = await request(declined.recordId, 2, START);
              assert.equal(
                await decide(
                  other.principalId,
                  declined.recordId,
                  again,
                  'APPROVED',
                  START,
                ),
                'decided',
              );
              assert.equal(
                await move(declined.recordId, 'start', 2),
                'succeeded',
              );
              assert.deepEqual(await holds(declined.recordId), ['2']);
              // The approved move answered the decline: it cannot hold again
              // on its account later.
              assert.deepEqual(
                (await released(declined.recordId)).map((r) => r.reason),
                [
                  'Released when the approval was declined; settled by a later move',
                ],
              );
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'TAKEN-LINE-1: after a declined approval a line’s own step holds nothing, so the approved move holds for every line',
            async () => {
              const strap = await w.stockItem('STRAP-1', '2');
              const bolt = await w.stockItem('BOLT-1', '3');
              const two = await w.order('JOB-T', [
                { description: 'Strap', qty: '2', item: strap },
                { description: 'Bolt', qty: '3', item: bolt },
              ]);
              const held = async () => (await holds(two.recordId)).toSorted();
              assert.equal(await move(two.recordId, 'submit', 1), 'succeeded');
              assert.deepEqual(await held(), ['2', '3']);
              const other = await decider(undefined, START_DECIDER);
              const answer = async (decision: 'APPROVED' | 'DECLINED') =>
                assert.equal(
                  await decide(
                    other.principalId,
                    two.recordId,
                    await request(two.recordId, 2, START),
                    decision,
                    START,
                  ),
                  'decided',
                );
              await answer('DECLINED');
              assert.deepEqual(
                await held(),
                [],
                'a declined approval let go of nothing',
              );
              const line = await w.world.read(
                'custom_repair_order_lines',
                two.lineIds[0]!,
              );
              assert.equal(
                await outcome(() =>
                  w.world.invoke('custom_repair_order_lines_action_look_at', {
                    recordId: two.lineIds[0]!,
                    expectedRevision: line.revision,
                  }),
                ),
                'succeeded',
              );
              const touched = await held();
              await answer('APPROVED');
              assert.equal(await move(two.recordId, 'start', 2), 'succeeded');
              assert.deepEqual(
                [touched, await held()],
                [[], ['2', '3']],
                'one touched line kept the approved move from holding the others',
              );
            },
          );

          await t.test(
            'the requester cannot decide their own request, and a declined decision moves and holds nothing',
            async () => {
              const own = await w.order('JOB-S', [
                { description: 'Fuse', qty: '2', item: w.item },
              ]);
              const before = await w.onHand();
              // The requester also holds the decider grant: the SQL authority
              // still refuses (0119 move_approval_decide, 'selfRefused').
              await decider(managerId);
              const approval = await request(own.recordId, 1);
              assert.equal(
                await decide(managerId, own.recordId, approval),
                'selfRefused',
              );
              const other = await decider();
              assert.equal(
                await decide(
                  other.principalId,
                  own.recordId,
                  approval,
                  'DECLINED',
                ),
                'decided',
              );
              assert.match(
                await move(own.recordId, 'parts_used', 1),
                new RegExp(`^${REQUIRED}`, 'u'),
              );
              assert.deepEqual(await holds(own.recordId), []);
              assert.match(
                await outcome(() => w.take(own.recordId)),
                /LINE_STOCK_DRAFT_REFUSED/u,
              );
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'review round 4 item 1 (rules A and C): a fresh record never declined holds nothing at the approved move the owner did not declare',
            async () => {
              // Lines change only at the start, so the record reaches
              // Requested holding nothing another way: its line names an
              // item that is not stocked when Submit runs (nothing to hold),
              // and the item is made a stocked one at Requested.
              const fresh = await w.order('JOB-F', [
                { description: 'Labour', qty: '2', item: w.labour },
              ]);
              const before = await w.onHand();
              assert.equal(
                await move(fresh.recordId, 'submit', 1),
                'succeeded',
              );
              assert.deepEqual(await holds(fresh.recordId), []);
              const labour = await w.world.read('item', w.labour);
              w.succeeded(
                await w.world.invoke('item_update', {
                  recordId: w.labour,
                  expectedRevision: labour.revision,
                  patch: {
                    [`${NS}:field.item_inventory_policy`]: `${NS}:option.item_inventory_policy_stocked`,
                  },
                }),
              );
              const other = await decider(undefined, START_DECIDER);
              const approval = await request(
                fresh.recordId,
                await revision(fresh.recordId),
                START,
              );
              assert.equal(
                await decide(
                  other.principalId,
                  fresh.recordId,
                  approval,
                  'APPROVED',
                  START,
                ),
                'decided',
              );
              assert.equal(
                await move(
                  fresh.recordId,
                  'start',
                  await revision(fresh.recordId),
                ),
                'succeeded',
              );
              // Start needs an approval but is not a declared hold move, and
              // no decline released a hold of this record: nothing is held.
              assert.deepEqual(await holds(fresh.recordId), []);
              assert.deepEqual(await released(fresh.recordId), []);
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'ruling 3: a declined approval past the first approval keeps the hold',
            async () => {
              const past = await w.order('JOB-P', [
                { description: 'Clip', qty: '1', item: w.item },
              ]);
              const before = await w.onHand();
              const first = await decider();
              const approval = await request(past.recordId, 1);
              assert.equal(
                await decide(first.principalId, past.recordId, approval),
                'decided',
              );
              assert.equal(
                await move(past.recordId, 'parts_used', 1),
                'succeeded',
              );
              assert.deepEqual(await holds(past.recordId), ['1']);
              // Checked is past the approval and not a take step; the move
              // between two steps that lead on keeps the hold (ruling d).
              assert.equal(await move(past.recordId, 'check', 2), 'succeeded');
              assert.deepEqual(await holds(past.recordId), ['1']);
              const finish = await request(past.recordId, 3, FINISH);
              const other = await decider(undefined, FINISH_DECIDER);
              assert.equal(
                await decide(
                  other.principalId,
                  past.recordId,
                  finish,
                  'DECLINED',
                  FINISH,
                ),
                'decided',
              );
              // The declined Finish is not the approval the hold waited for.
              assert.deepEqual(await holds(past.recordId), ['1']);
              assert.deepEqual(await released(past.recordId), []);
              assert.equal(await w.onHand(), before);
            },
          );

          await t.test(
            'review round 5 ruling 3: a declined Cancel request keeps the hold; approved, it releases, and the declared way back holds again',
            async () => {
              const item = await w.stockItem('CANCEL-1', '2');
              const kept = await w.order('JOB-C', [
                { description: 'Seal', qty: '2', item },
              ]);
              assert.equal(await move(kept.recordId, 'submit', 1), 'succeeded');
              assert.deepEqual(await holds(kept.recordId), ['2']);
              const cancel = await request(kept.recordId, 2, CANCEL_REQUEST);
              const other = await decider(undefined, CANCEL_DECIDER);
              assert.equal(
                await decide(
                  other.principalId,
                  kept.recordId,
                  cancel,
                  'DECLINED',
                  CANCEL_REQUEST,
                ),
                'decided',
              );
              // The record carries on at Requested, so it keeps its stock.
              assert.deepEqual(await holds(kept.recordId), ['2']);
              assert.deepEqual(await released(kept.recordId), []);
              // Approved, the same move releases; the declared way back holds.
              const again = await request(kept.recordId, 2, CANCEL_REQUEST);
              assert.equal(
                await decide(
                  other.principalId,
                  kept.recordId,
                  again,
                  'APPROVED',
                  CANCEL_REQUEST,
                ),
                'decided',
              );
              assert.equal(
                await move(kept.recordId, 'cancel_request', 2),
                'succeeded',
              );
              assert.deepEqual(await holds(kept.recordId), []);
              assert.equal(
                await move(kept.recordId, 'restore', 3),
                'succeeded',
              );
              assert.deepEqual(await holds(kept.recordId), ['2']);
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
