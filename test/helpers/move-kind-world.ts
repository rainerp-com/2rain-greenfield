/**
 * MOVE-KIND-1's PostgreSQL world, shared by the two move-kind files (split by
 * CANCEL-EFFECTS-1 for the shard time limit; same cases): a repair order (a
 * test case only, rule 17) whose Start and Withdraw moves need a staff
 * approval; Submit, Parts used and Revive hold; Cancel and Invoice release.
 * Withdraw starts with no declared meaning.
 */
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import pg from 'pg';

import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { ent } from './line-stock-fixture.js';
import { MANAGER, prepareLineStockWorld } from './line-stock-world.js';
import { LINEAGE_INSTALL_VOLUME, withEphemeralPostgres } from './postgres.js';

export const NS = 'northstar.app';
export const op = (local: string) => `${NS}:operation.custom_${local}`;
export const state = (local: string) =>
  `${NS}:state.custom_repair_order_${local}`;
export const RESERVATION = `${NS}:entity.reservation`;
export const rf = (name: string) => `${NS}:field.reservation_${name}`;
export const PARTS_USED = op('repair_order_action_parts_used');
export const SUBMIT = op('repair_order_action_submit');
export const START = op('repair_order_action_start');
export const WITHDRAW = op('repair_order_action_withdraw');
export const REVIVE = op('repair_order_action_revive');
export const CANCEL = op('repair_order_action_cancel');
export const INVOICE = op('repair_order_action_invoice');
export const START_DECIDER = `${NS}:permission.custom_repair_order_approve_start`;
export const WITHDRAW_DECIDER = `${NS}:permission.custom_repair_order_approve_withdraw`;
export const ACTIVE = `${NS}:option.reservation_state_active`;
export const RELEASED = `${NS}:option.reservation_state_released`;

export const outcome = async (run: () => Promise<unknown>) => {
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

/** Builds the world, runs `body` with its helpers, and tears it down. */
export async function withMoveKindWorld(
  name: string,
  _t: TestContext,
  body: (h: MoveKindWorld) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const w = await prepareLineStockWorld(connection, pool, name, {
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
            [tenantId, environmentId, roleId, permission, ent('repair_order')],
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
        await body({
          w,
          pool,
          view,
          approvals,
          contextFor,
          managerId,
          revision,
          requestAndDecide,
          move,
          holds,
          released,
          withdrawer,
          starter,
          order,
        });
      } finally {
        await runtimePool.end();
        await w.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

/** What a move-kind case reads and presses. */
export interface MoveKindWorld {
  readonly w: Awaited<ReturnType<typeof prepareLineStockWorld>>;
  readonly pool: pg.Pool;
  readonly view: <T>(run: (v: RequestRuntimeView) => Promise<T>) => Promise<T>;
  readonly approvals: PostgresMoveApprovalService;
  readonly contextFor: (
    principalId: string,
  ) => ReturnType<AuthenticatedRequestEntryAdapter['enter']>;
  readonly managerId: string;
  readonly revision: (recordId: string) => Promise<number>;
  readonly requestAndDecide: (
    principalId: string,
    recordId: string,
    operationId: string,
    decision: 'APPROVED' | 'DECLINED',
  ) => Promise<unknown>;
  readonly move: (recordId: string, local: string) => Promise<string>;
  readonly holds: (recordId: string) => Promise<string[]>;
  readonly released: (recordId: string) => Promise<(string | null)[]>;
  readonly withdrawer: string;
  readonly starter: string;
  readonly order: (
    sku: string,
    qty: string,
  ) => Promise<{ readonly recordId: string }>;
}

/** The owner's reviewed change that marks Withdraw as cancelling the record. */
export const MARK_WITHDRAW = {
  kind: 'extendLifecycle',
  entity: ent('repair_order'),
  states: [],
  transitions: [],
  meanings: [{ action: 'Withdraw', cancels: true }],
} as const;
