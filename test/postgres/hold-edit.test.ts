// postgres-suite: postgres-154 (estimate 565 s)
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
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import pg from 'pg';

import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { composedApplicationSeed } from '../../packages/domain/src/app/seed.js';
import { customerDecisionHeldBySlip } from '../../packages/postgres-provider/src/line-stock-guard.js';
import {
  requiresIssueReview,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import {
  ent,
  hostChange,
  lineStockMember,
  rel,
} from '../helpers/line-stock-fixture.js';
import { MANAGER, prepareLineStockWorld } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
type Row = Record<string, unknown>;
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

/**
 * HOLD-EDIT-1, orchestrator ruling 3b. A take-step edit strands a waiting
 * slip on a record, and the customer then decides on a link. The record
 * stands at Open, a take step, with a parts slip Ready; the customer's
 * Approve is the Parts used move (Open to Parts used, between two take
 * steps). The owner moves Take to Done only: Approve now leaves the take
 * steps but starts outside them, so the link stays (the narrowed rule), and
 * the customer decision door's own slip check (platform.contact_decide,
 * migration 0203) refuses it while the slip waits: nothing moves, staff read
 * why on the record, and once staff discard the slip the customer decides.
 *
 * Claim with an expected-red control (hold-edit-decide-slip-waits): the
 * door's one call to contact_decision_slip_waits refuses the decision.
 */
test(
  'HOLD-EDIT-1 ruling 3b: after a take-step edit strands a waiting slip, the customer decision is refused, nothing moves, staff read why, and it works once the slip is discarded',
  { timeout: 1_500_000 },
  async () => {
    await withCustomerLink('hold-edit-decide', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      const ORDER = ent('repair_order');
      const LINES = rel('repair_order_lines_parent');
      const field = (local: string) => `${NS}:field.custom_${local}`;
      // The repair order, a customer to approve it, a Revised step, and
      // "Lines take stock" with Take at Open, Parts used and Revised.
      // Created in one change set, as Customize does for a new record type.
      const host = hostChange() as { kind: string; patches: Row[] };
      const lifecycle = host.patches.find(
        (p) => p.kind === 'declareLifecycle',
      )! as { states: Row[]; transitions: Row[] };
      lifecycle.states.push({ label: 'Revised', role: 'inProgress' });
      lifecycle.transitions.push({
        label: 'Revise',
        from: 'Open',
        to: 'Revised',
      });
      host.patches.push({
        kind: 'addLink',
        entity: ORDER,
        target: `${NS}:entity.party`,
        label: 'Approver',
        recipientScope: 'tenantShared',
        required: false,
      });
      await f.live(host);
      await f.live(
        lineStockMember(
          { noun: 'parts' },
          {
            take: {
              when: 'button',
              inStates: [state('open'), state('parts_used'), state('revised')],
            },
          },
        ),
      );
      const sheet = {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: `${NS}:template.custom_repair_estimate`,
        revisionId: `${NS}:revision.custom_repair_estimate_1`,
        previousRevisionId: null,
        entityId: ORDER,
        label: 'Repair estimate',
        documentKind: 'quote',
        headerQueryId: `${NS}:query.custom_repair_order_get`,
        identityFieldId: field('repair_order_name'),
        currencyFieldId: null,
        format: {
          locale: 'en-CA',
          timeZone: 'America/Edmonton',
          currency: 'CAD',
          dateStyle: 'medium',
          numberGrouping: true,
          pageSize: 'LETTER',
        },
        layout: [
          { kind: 'heading', text: 'Estimate' },
          {
            kind: 'field',
            label: 'Repair',
            fieldId: field('repair_order_name'),
          },
        ],
        pageNumbers: true,
      };
      await f.live(sheet);
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const offered = targets.find((x) => x.revisionId === sheet.revisionId)!;
      const moveOf = (label: string) =>
        offered.moves!.find((m) => m.label === label)!.operationId;
      const link = draftCustomerLink(targets, {
        kind: 'declareCustomerLink',
        revisionId: sheet.revisionId,
        label: 'Approve repair',
        contactRelationId: `${NS}:relation.custom_repair_order_approver`,
        maximumLifetimeHours: 2,
        approveOperationId: moveOf('Parts used'),
        declineOperationId: moveOf('Revise'),
      });
      await f.live(link);
      const disclosed = field('repair_order_name');
      await f.pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
         WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
        [
          tenantId,
          environmentId,
          f.principalId,
          disclosed.replace(':field.', ':permission.customer_disclose_'),
          disclosed,
        ],
      );

      // Stock at the van: the demo seed's item and location, ten on hand.
      const seed = composedApplicationSeed('distributor');
      const seeded = (kind: string) =>
        seed.find((r) => r.operationId === `${NS}:operation.${kind}_create`)!
          .recordId;
      const item = seeded('item'),
        van = seeded('location');
      const baseUnit = String(
        (await f.world.read('item', item)).values[`${NS}:field.item_base_unit`],
      );
      const opening = randomUUID();
      const at = new Date().toISOString();
      await f.world.create(
        'inventory_transaction',
        {
          actor_id: 'fixture',
          effective_at: at,
          recorded_at: at,
          reason_code: 'SETUP',
          reason_narrative: 'Opening balance',
          source_id: opening,
          source_type: 'inventoryTransaction',
          state: `${NS}:option.inventory_transaction_state_draft`,
          type: `${NS}:option.inventory_transaction_type_adjustment`,
        },
        {},
        opening,
      );
      await f.world.create(
        'inventory_transaction_line',
        {
          item_id: item,
          to_location_id: van,
          line_number: '1',
          quantity: '10',
          unit_id: baseUnit,
        },
        { transaction: opening },
      );
      {
        const post = `${NS}:operation.inventory_transaction_post`;
        const runtime = f.app.runtime;
        const needsReview = await runtime.entry.run(MANAGER, async (v) =>
          requiresIssueReview(v, post),
        );
        const result = needsReview
          ? await runtime.entry.run(MANAGER, async (v) => {
              const reviewed =
                await runtime.operationGateway.prepareIssueConfirmation(
                  v,
                  post,
                  opening,
                  company,
                );
              return runtime.operationGateway.invoke(
                v,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: post,
                  input: reviewed.review.input,
                  confirmationGrant: reviewed.grant,
                  idempotencyKey: randomUUID(),
                },
                runtime.operationMediation.issueInvocation(v, 'UI'),
              );
            })
          : await f.world.invoke('inventory_transaction_post', {
              recordId: opening,
              expectedRevision: 1,
            });
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      }

      // A repair order at Open with one stocked line, and a slip waiting.
      const recordId = randomUUID();
      const made = await f.world.invoke('custom_repair_order_create', {
        recordId,
        legalEntityId: company,
        values: { [field('repair_order_name')]: 'RO-STRANDED' },
        relations: {
          [rel('repair_order_take_from')]: van,
          [rel('repair_order_approver')]: f.morgan,
        },
      });
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      const line = await f.world.invoke('custom_repair_order_lines_create', {
        recordId: randomUUID(),
        legalEntityId: company,
        values: {
          [field('repair_order_lines_line_number')]: '1',
          [field('repair_order_lines_description')]: 'Hose',
          [field('repair_order_lines_qty')]: '1',
        },
        relations: {
          [LINES]: recordId,
          [rel('repair_order_lines_item')]: item,
        },
      });
      assert.equal(line.outcome, 'succeeded', JSON.stringify(line));
      const taken = await f.world.invoke(
        'custom_repair_order_lines_stock_draft_take',
        { recordId },
      );
      assert.equal(taken.outcome, 'succeeded', JSON.stringify(taken));

      // Physical names from the released plan, for reads only.
      const physical = async (entityId: string, machine: string) =>
        (
          await f.pool.query<{ tab: string; state: string }>(
            `SELECT ent->>'physicalTableName' AS tab,
               (SELECT c->>'physicalName' FROM jsonb_array_elements(ent->'columns') c
                 WHERE c->>'canonicalFieldId'=$4) AS state
             FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
             WHERE ent->>'entityId'=$3`,
            [
              tenantId,
              environmentId,
              entityId,
              `${NS}:derived_state_field.machine.custom_${machine}`,
            ],
          )
        ).rows[0]!;
      const header = await physical(ORDER, 'repair_order');
      const slipTable = await physical(
        ent('repair_order_lines_stock_slip'),
        'repair_order_lines_stock_slip',
      );
      const stateOf = async () =>
        (
          await f.pool.query<{ state: string }>(
            `SELECT "${header.state}" AS state FROM north_star_module."${header.tab}" WHERE record_id=$1`,
            [recordId],
          )
        ).rows[0]!.state;
      const slipOf = (
        await f.pool.query<{ relation: string; name: string }>(
          `SELECT (SELECT r #>> '{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
                    WHERE r->>'relationId'=$3) AS relation,
                  (SELECT c->>'physicalName' FROM jsonb_array_elements(ent->'columns') c
                    WHERE c->>'canonicalFieldId'=$4) AS name
             FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
            WHERE ent->>'entityId'=$5`,
          [
            tenantId,
            environmentId,
            rel('repair_order_lines_stock_slip_repair_order'),
            field('repair_order_lines_stock_slip_name'),
            ent('repair_order_lines_stock_slip'),
          ],
        )
      ).rows[0]!;
      // This record's slips only.
      const slip = async () =>
        (
          await f.pool.query<{ id: string; name: string; state: string }>(
            `SELECT record_id::text AS id, "${slipOf.name}" AS name, "${slipTable.state}" AS state
               FROM north_star_module."${slipTable.tab}" WHERE "${slipOf.relation}"=$1 ORDER BY 2`,
            [recordId],
          )
        ).rows;
      const readied = await slip();
      assert.deepEqual(
        readied.map((r) => r.state),
        [`${NS}:state.custom_repair_order_lines_stock_slip_ready`],
        'Take readied one slip',
      );
      // The owner moves Take to Done only. Approve (Open to Parts used)
      // now leaves the take steps from outside them: the change applies.
      await f.live({
        kind: 'extendLifecycle',
        entity: ORDER,
        states: [],
        transitions: [],
        stock: { lines: LINES, takeIn: ['Done'] },
      });

      const waiting = (await slip())[0]!;
      assert.deepEqual(
        waiting,
        readied[0],
        'publishing the take-step edit left the slip as it was',
      );

      // Staff issue the estimate to the customer, who opens it.
      const versionId = (
        await f.publish(recordId, 'custom_repair_order', sheet.templateId)
      ).versionId;
      const issued = await f.staffAction(
        'issue',
        recordId,
        versionId,
        null,
        company,
        link.definitionId,
      );
      assert.ok(issued.contactInvitation);
      const token = new URLSearchParams(
        new URL(issued.contactInvitation).hash.slice(1),
      ).get('invite')!;
      const claims = f.identity.invitations.read(token, f.realm.origin);
      const handle = await f.redeem(
        { url: issued.contactInvitation, claims },
        await f.account(f.morgan),
      );
      assert.ok(handle, 'the named contact redeems the invitation');
      const grantDigest = (
        await f.pool.query<{ digest: string }>(
          'SELECT digest FROM platform.contact_grants WHERE grant_id=$1',
          [claims.grant],
        )
      ).rows[0]!.digest;
      const approve = async () => {
        const proof = digest(randomBytes(32).toString('base64url'));
        const opened = await f.reader.query<{ opened: boolean }>(
          'SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7) AS opened',
          [
            tenantId,
            environmentId,
            digest(handle),
            f.realm.generation,
            claims.grant,
            proof,
            digest(randomBytes(32).toString('base64url')),
          ],
        );
        assert.equal(opened.rows[0]?.opened, true);
        return (
          await f.reader.query<{ to_state: string }>(
            'SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [
              tenantId,
              environmentId,
              digest(handle),
              f.realm.generation,
              claims.grant,
              randomUUID(),
              'approve',
              grantDigest,
              proof,
            ],
          )
        ).rows;
      };

      // Refused while the stranded slip waits: nothing moved.
      assert.deepEqual(
        await approve(),
        [],
        'a customer decision moved a record out of the take steps while its slip waits',
      );
      assert.equal(await stateOf(), state('open'));
      assert.equal(
        (await slip())[0]?.state,
        `${NS}:state.custom_repair_order_lines_stock_slip_ready`,
      );
      // Staff read why on the record, in plain words.
      const access = await f.app.runtime.entry.run({}, (v) =>
        f.app.runtime.documents!.contactAccess!(v, {
          surfaceId: `${NS}:surface.custom_repair_order_detail`,
          recordId,
          companyId: company,
        }),
      );
      assert.ok(access.events.some((e) => e.event === 'refuse'));
      const slipName = waiting.name;
      // Both moves of the link now leave the take steps from Open.
      assert.deepEqual(access.notices, [
        customerDecisionHeldBySlip(
          'Approve repair',
          'approve',
          'parts',
          slipName,
        ),
        customerDecisionHeldBySlip(
          'Approve repair',
          'decline',
          'parts',
          slipName,
        ),
      ]);

      // Staff discard the slip; the customer's decision now goes through.
      const discarded = await f.world.invoke(
        'custom_repair_order_lines_stock_slip_action_discard',
        {
          recordId: waiting.id,
          expectedRevision: (
            await f.world.read(
              'custom_repair_order_lines_stock_slip',
              waiting.id,
            )
          ).revision,
        },
      );
      assert.equal(discarded.outcome, 'succeeded', JSON.stringify(discarded));
      const decided = await approve();
      assert.equal(
        decided.length,
        1,
        'the customer decides once nothing waits',
      );
      assert.equal(decided[0]!.to_state, state('parts_used'));
      assert.equal(await stateOf(), state('parts_used'));
      const after = await f.app.runtime.entry.run({}, (v) =>
        f.app.runtime.documents!.contactAccess!(v, {
          surfaceId: `${NS}:surface.custom_repair_order_detail`,
          recordId,
          companyId: company,
        }),
      );
      assert.equal(after.notices, undefined);
    });
  },
);
