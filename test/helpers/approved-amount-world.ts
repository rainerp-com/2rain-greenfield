/**
 * APPROVED-AMOUNT-1: the company of approved-amount-design.ts, running, with a
 * manager who writes and presses, a lead (Lea) and the owner (Olive) who approve,
 * and Ivo, who may change an estimate and may not read one.
 *
 * Disclosed fixture setup: as approve-by-amount-world.ts: staff accounts are
 * rows; people get their roles by the owner's signed decision.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import type { RecordApprovalRequest } from '../../packages/runtime/src/record-approvals.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  COMPANY,
  NS,
  worldOver,
  type AgentWorld,
} from '../agent/agent-world.js';
import {
  approvedAmountRelease,
  entity,
  field,
  relation,
} from './approved-amount-design.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';
import { withStaffOwner } from './staff-role-assignment.js';

const LOCATION = '71000000-0000-4000-8000-000000000021';

export type Run = <T>(
  work: (view: RequestRuntimeView) => Promise<T>,
) => Promise<T>;
export type Door = 'UI' | 'AGENT' | 'IMPORT' | 'SYSTEM';
type Values = Readonly<Record<string, ImmutableJsonValue>>;

export interface ApprovedAmountWorld {
  readonly app: Awaited<ReturnType<typeof startComposedApplication>>;
  readonly pool: pg.Pool;
  /** The connection the server itself writes with. */
  readonly runtimePool: pg.Pool;
  readonly world: AgentWorld;
  readonly manager: Run;
  readonly lea: Run;
  readonly owner: Run;
  make(of: string, values: Values, links?: Values): Promise<string>;
  /** A field of a record now, by its local name. */
  at(of: string, id: string, name: string): Promise<unknown>;
  /** Its outcome, or the refusal as `CODE: sentence`. */
  edit(of: string, id: string, patch: Values, door?: Door): Promise<string>;
  press(
    operation: string,
    of: string,
    id: string,
    values?: Values,
    who?: Run,
  ): Promise<string>;
  /** A move with a linked step, reviewed and confirmed as its page does. */
  confirm(operation: string, id: string): Promise<string>;
  /** The manager asks for a move or a change. */
  ask(operation: string, input: Values): Promise<string>;
  decide(who: Run, approvalId: string): Promise<string>;
  /** Asked, approved by the lead and pressed. */
  approve(operation: string, of: string, id: string): Promise<void>;
  /** A record as an older version left it: written past every check. */
  before(of: string, id: string, name: string, value: string): Promise<void>;
  /** So many of an order's line arrive, without a cost. */
  receive(
    order: string,
    line: string,
    item: string,
    quantity: string,
  ): Promise<void>;
  /** "Close open remainder" of an order's line. */
  closeRest(line: string): Promise<string>;
  history(of: string, id: string): Promise<readonly RecordApprovalRequest[]>;
  /** The request of this record that waits now. */
  waiting(id: string): Promise<{ readonly id: string; readonly role: string }>;
}

export async function withApprovedAmounts(
  name: string,
  work: (company: ApprovedAmountWorld) => Promise<void>,
  changes?: Parameters<typeof approvedAmountRelease>[0],
): Promise<void> {
  await withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const app = await startComposedApplication({
        compiledApplication: approvedAmountRelease(changes),
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: name,
        port: 0,
      });
      const runtimePool = new pg.Pool({
        ...connection,
        max: 6,
        user: 'north_star_runtime',
      });
      try {
        const { runtime } = app;
        const world = worldOver(runtime, String(connection.database));
        const manager: Run = (run) =>
          runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            run,
          );
        const invoke = (
          who: Run,
          local: string,
          input: Values,
          door: Door = 'UI',
        ) =>
          who((view) => {
            const operationId = `${NS}:operation.${local}`;
            const definition = parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find((one) => one.operationId === operationId);
            assert.ok(definition, `no operation ${operationId}`);
            return runtime.operationGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant:
                  definition.confirmation === 'humanRequired'
                    ? runtime.operationMediation.issueConfirmationGrant(
                        view,
                        operationId,
                        input,
                      )
                    : null,
              },
              runtime.operationMediation.issueInvocation(view, door, COMPANY),
            );
          }).then(
            (result) => String(result.outcome),
            (error: unknown) =>
              `${String((error as { code?: unknown }).code)}: ${error instanceof Error ? error.message : String(error)}`,
          );
        const revision = async (of: string, id: string) =>
          (await world.read(of, id)).revision;
        const named = (of: string, values: Values) =>
          Object.fromEntries(
            Object.entries(values).map(([local, value]) => [
              field(`${of}_${local}`),
              value,
            ]),
          );
        const ask: ApprovedAmountWorld['ask'] = (operation, input) =>
          manager((view) =>
            runtime.recordApprovals.submit(
              view,
              `${NS}:operation.${operation}`,
              input,
              COMPANY,
            ),
          );
        const decide: ApprovedAmountWorld['decide'] = (who, approvalId) =>
          who((view) =>
            runtime.recordApprovals.decide(
              view,
              approvalId,
              'APPROVED',
              'I checked it',
            ),
          );
        const press: ApprovedAmountWorld['press'] = async (
          operation,
          of,
          id,
          values,
          who = manager,
        ) =>
          invoke(who, operation, {
            recordId: id,
            expectedRevision: await revision(of, id),
            ...(values ? { arguments: named(of, values) } : {}),
          });
        const [tenantId, environmentId] = await manager(async (view) => [
          view.tenantId,
          view.environmentId,
        ]);
        await withStaffOwner(
          pool,
          connection,
          { tenantId: tenantId!, environmentId: environmentId! },
          async ({ erpHandle, account, give }) => {
            const views = new PostgresRequestRuntimeViewService(runtimePool);
            const policy = new PostgresCurrentPolicyGateway(runtimePool, []);
            const ownerEntry = new AuthenticatedRequestRuntimeEntryAdapter(
              staffRequestEntry(runtimePool, () => ({
                tenantId: tenantId!,
                environmentId: environmentId!,
                digest: digest(erpHandle),
                foreground: true,
              })),
              views,
              policy,
            );
            const lea = await account('Lea Lead');
            await give(lea, 'Lead');
            const leaEntry = new AuthenticatedRequestRuntimeEntryAdapter(
              new AuthenticatedRequestEntryAdapter(async () => ({
                tenantId: tenantId!,
                environmentId: environmentId!,
                principalId: lea,
              })),
              views,
              policy,
            );
            const asLea: Run = (run) => leaEntry.run({}, run);
            await work({
              app,
              pool,
              runtimePool,
              world,
              manager,
              lea: asLea,
              owner: (run) => ownerEntry.run({}, run),
              async make(of, values, links = {}) {
                const recordId = randomUUID();
                const made = await invoke(manager, `${of}_create`, {
                  recordId,
                  legalEntityId: COMPANY,
                  values: named(of, values),
                  relations: Object.fromEntries(
                    Object.entries(links).map(([local, target]) => [
                      relation(`${of}_${local}`),
                      target,
                    ]),
                  ),
                });
                assert.equal(made, 'succeeded');
                return recordId;
              },
              at: async (of, id, local) =>
                (await world.read(of, id)).values[field(`${of}_${local}`)],
              edit: async (of, id, patch, door) =>
                invoke(
                  manager,
                  `${of}_update`,
                  {
                    recordId: id,
                    expectedRevision: await revision(of, id),
                    patch: named(of, patch),
                  },
                  door,
                ),
              press,
              confirm: (local, id) =>
                manager(async (view) => {
                  const operationId = `${NS}:operation.${local}`;
                  const by = () =>
                    runtime.operationMediation.issueInvocation(
                      view,
                      'UI',
                      COMPANY,
                    );
                  const reviewed =
                    await runtime.operationGateway.prepareMoveReview(
                      view,
                      by(),
                      operationId,
                      id,
                      COMPANY,
                    );
                  assert.ok(reviewed.input, JSON.stringify(reviewed.review));
                  return runtime.operationGateway.invoke(
                    view,
                    {
                      schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                      operationId,
                      input: reviewed.input,
                      idempotencyKey: randomUUID(),
                      confirmationGrant: reviewed.grant ?? null,
                    },
                    by(),
                  );
                }).then(({ outcome }) => outcome),
              ask,
              decide,
              async approve(operation, of, id) {
                const asked = await ask(operation, {
                  recordId: id,
                  expectedRevision: await revision(of, id),
                });
                assert.equal(await decide(asLea, asked), 'decided');
                assert.equal(await press(operation, of, id), 'succeeded');
              },
              async before(of, id, local, value) {
                const written = await pool.query(
                  `UPDATE north_star_module.${physicalNameFor('table', entity(of))}
                      SET ${physicalNameFor('column', field(`${of}_${local}`))} = $2
                    WHERE record_id = $1`,
                  [id, value],
                );
                assert.equal(written.rowCount, 1);
              },
              async receive(order, line, item, quantity) {
                const receipt = await world.create(
                  'goods_receipt',
                  {
                    state: `${NS}:option.goods_receipt_state_draft`,
                    kind: `${NS}:option.goods_receipt_kind_initial`,
                    effective_at: new Date().toISOString(),
                    location_id: LOCATION,
                    reason_code: 'RECEIVE',
                    reason_narrative: 'Part of it',
                  },
                  { order },
                );
                await world.create(
                  'goods_receipt_line',
                  {
                    line_number: '1',
                    item_id: item,
                    quantity,
                    unit_id: 'EA',
                    cost_status: `${NS}:option.goods_receipt_line_cost_status_absent`,
                    unit_cost: null,
                    currency: null,
                    reversal_of_movement_id: null,
                  },
                  { receipt: receipt.recordId, order_line: line },
                );
                assert.equal(
                  await press(
                    'goods_receipt_post',
                    'goods_receipt',
                    receipt.recordId,
                  ),
                  'succeeded',
                );
              },
              closeRest: async (line) =>
                invoke(manager, 'purchase_order_line_amend', {
                  recordId: line,
                  expectedRevision: await revision('purchase_order_line', line),
                  arguments: { reason: 'The rest is not coming' },
                }),
              history: (of, id) =>
                manager((view) =>
                  runtime.recordApprovals.history(view, {
                    entityId: entity(of),
                    recordId: id,
                    companyId: COMPANY,
                  }),
                ),
              async waiting(id) {
                const { rows } = await pool.query<{ id: string; role: string }>(
                  `SELECT approval_id::text AS id, approver_role_key AS role
                     FROM platform.record_move_approvals
                    WHERE record_id = $1 AND status = 'PENDING'`,
                  [id],
                );
                assert.equal(rows.length, 1);
                return rows[0]!;
              },
            });
          },
        );
      } finally {
        await runtimePool.end();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}
