/**
 * DAILY-STEP on the seeded release: the schedule's robot lists purchase orders
 * through the application's own query gateway and writes one note on each through its
 * operation gateway. The due reader and the step are test parts.
 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';

import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import {
  dailyAct,
  dailyRefusalWords,
  postgresDailyItemsPort,
} from '../../packages/postgres-provider/src/daily-items.js';
import {
  PostgresSchedules,
  postgresScheduleWorkPort,
} from '../../packages/postgres-provider/src/schedules.js';
import {
  PostgresStandingAuthorities,
  type StandingAuthorityEntry,
} from '../../packages/postgres-provider/src/standing-authority.js';
import {
  dailyListing,
  drainDailyItems,
  type DailyAct,
  type DailyWork,
} from '../../packages/runtime/src/daily-work.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { runSchedulePass } from '../../packages/runtime/src/schedule-work.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, withAgentWorlds } from '../agent/agent-world.js';
import { f, ids, op, q } from '../agent/arrange.js';
import { recurrence, TEST_DAILY_KIND } from './daily-step.js';
import { decisionDesk, giveRole, signedIn } from './standing-authority.js';

const ROLE = 'local-demo-full-release';
export const UPDATE = op('purchase_order_update');
export const NOTE = 'Looked at by the daily run';
export const nameOf = (work: Promise<unknown>) =>
  work.then(
    () => 'ok',
    (error: unknown) => (error instanceof Error ? error.name : 'error'),
  );

export async function withDailyRunWorld<T>(
  label: string,
  orderCount: number,
  run: (w: DailyRunWorld) => Promise<T>,
): Promise<T> {
  return withAgentWorlds(label, async (worlds) => {
    const opened = await openDailyRunWorld(worlds, label, orderCount);
    try {
      return await run(opened);
    } finally {
      await opened.close();
    }
  });
}
export type DailyRunWorld = Awaited<ReturnType<typeof openDailyRunWorld>>;

async function openDailyRunWorld(
  worlds: Parameters<Parameters<typeof withAgentWorlds>[1]>[0],
  label: string,
  orderCount: number,
) {
  const world = await worlds.fresh(label);
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  const { host, port } = new URL(world.databaseUrl);
  const connection = {
    host: host.split(':')[0]!,
    port: Number(port),
    database: world.databaseName,
  };
  const runtime = new pg.Pool({ ...connection, user: 'north_star_runtime' });
  const worker = new pg.Pool({
    ...connection,
    user: 'north_star_workflow_worker',
  });
  const { tenantId, environmentId } = world.runtime.identity;
  const scope = { tenantId, environmentId };
  const desk = decisionDesk(connection, scope);
  // Ann holds the working role in this company; Cora holds it everywhere.
  const ann = await signedIn(admin, scope);
  await giveRole(admin, scope, ann.principalId, ROLE, COMPANY);
  const cora = await signedIn(admin, scope);
  await giveRole(admin, scope, cora.principalId, ROLE, null);
  const grants = (
    await admin.query<{ permission: string; resource: string }>(
      `SELECT permission_id AS permission, resource_id AS resource FROM platform.current_policy_permission_grants g
             JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
            WHERE (r.tenant_id,r.environment_id,r.role_key)=($1,$2,$3) AND g.revoked_at IS NULL`,
      [tenantId, environmentId, ROLE],
    )
  ).rows;
  const catalog = await world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) =>
      parsePinnedOperationCatalog(view.projections.operation.payload),
  );
  const entry = (operationId: string): StandingAuthorityEntry => {
    const { permissionId } = catalog.find(
      (o) => o.operationId === operationId,
    )!;
    return {
      operation: operationId,
      permission: permissionId,
      resource: grants.find((g) => g.permission === permissionId)!.resource,
    };
  };
  const reads = grants
    .filter(
      (g) =>
        g.permission.startsWith('northstar.runtime:permission.semantic') ||
        g.resource === 'northstar.runtime:scope.legal-entity' ||
        /permission\.(?:purchase_order|party|item|legal_entity)_read$/u.test(
          g.permission,
        ),
    )
    .map((g): StandingAuthorityEntry => ({ operation: null, ...g }));

  const orders: string[] = [];
  for (let n = 0; n < orderCount; n += 1)
    orders.push(
      (
        await world.create('purchase_order', {
          supplier_party_id: ids().cascade,
          order_date: new Date().toISOString(),
          currency: 'CAD',
        })
      ).recordId,
    );
  orders.sort();

  const listOrders = async (view: RequestRuntimeView, company: string) =>
    (
      await world.runtime.queryGateway.invoke(view as never, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: q('purchase_order_list'),
        arguments: {
          includeArchived: false,
          ['northstar.app:parameter.purchase_order_list_legal_entity_scope']:
            company,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 100,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
          },
        },
      })
    ).records;
  const getItem = (view: RequestRuntimeView) =>
    world.runtime.queryGateway.invoke(view as never, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: q('item_get'),
      arguments: { recordId: ids().notebook },
    });
  const probed: Record<string, string> = {};
  /** What makes an order due; the same cause is never acted on twice. */
  const cause = { text: 'no note yet' };
  /** X: an order whose note is not the run's. Y: write that note. */
  const work: DailyWork = {
    kind: TEST_DAILY_KIND,
    due: {
      async read({ view, companyId, after }) {
        probed.otherCompany = await nameOf(listOrders(view, randomUUID()));
        const due = (await listOrders(view, companyId))
          .filter((o) => o.values[f('purchase_order_notes')] !== NOTE)
          .map(({ recordId }) => ({ recordId, because: cause.text }))
          .filter(({ recordId }) => after === null || recordId > after)
          .sort((a, b) => (a.recordId < b.recordId ? -1 : 1));
        return { due, next: null };
      },
    },
    step: {
      operationId: UPDATE,
      async prepare({ view, companyId, recordId }) {
        const order = (await listOrders(view, companyId)).find(
          (o) => o.recordId === recordId,
        );
        return order
          ? {
              input: {
                recordId,
                expectedRevision: order.revision,
                patch: { [f('purchase_order_notes')]: NOTE },
              },
            }
          : { nothing: 'The record is no longer there.' };
      },
    },
  };
  const policy = new PostgresCurrentPolicyGateway(runtime, []);
  const items = {
    ...postgresDailyItemsPort(runtime, worker, policy),
    scopes: async () => [scope],
  };
  const act = dailyAct(
    world.runtime.operationGateway,
    world.runtime.operationMediation,
  );
  const drain = (does: DailyAct = act, maxItemsPerPass = 1_000) =>
    drainDailyItems(items, {
      works: [work],
      act: does,
      words: dailyRefusalWords,
      passBudgetMs: 60_000,
      maxItemsPerPass,
    });
  /** The authority `start` signed last. */
  const lastAuthority = { id: '' };
  const start = async (owner: typeof ann) => {
    const scheduleId = randomUUID();
    const schedules = new PostgresSchedules(runtime, recurrence, [
      TEST_DAILY_KIND,
    ]);
    await schedules.save(owner.context, {
      companyId: COMPANY,
      scheduleId,
      kind: TEST_DAILY_KIND,
      rule: { at: '08:00', start: '2026-01-01' },
      payload: {},
      expectedRevision: 0,
    });
    const authority = await new PostgresStandingAuthorities(runtime).prepare(
      owner.context,
      {
        companyId: COMPANY,
        scheduleId,
        scheduleRevision: 1,
        allowed: [entry(UPDATE), entry(op('item_update')), ...reads],
      },
    );
    await desk.sign(owner, COMPANY, authority);
    lastAuthority.id = authority;
    return scheduleId;
  };
  const list = async (scheduleId: string, day: string) => {
    await admin.query(
      `UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-interval '1 minute',
                  armed_at=clock_timestamp()-interval '1 day' WHERE schedule_id=$1`,
      [scheduleId, day],
    );
    await runSchedulePass(
      { ...postgresScheduleWorkPort(worker), scopes: async () => [scope] },
      {
        kinds: [dailyListing(work, items, dailyRefusalWords)],
        recurrence: () => ({
          key: '2099-01-01',
          dueAt: new Date(Date.now() + 86_400_000),
        }),
        passBudgetMs: 60_000,
      },
    );
  };
  const rows = async (scheduleId: string) =>
    (
      await admin.query<{
        record: string;
        state: string;
        reason: string | null;
      }>(
        'SELECT record_id AS record, state, reason FROM platform.daily_items WHERE schedule_id=$1 ORDER BY occurrence_key, record_id',
        [scheduleId],
      )
    ).rows;
  const written = async () =>
    Number(
      (
        await admin.query<{ n: string }>(
          `SELECT count(*) AS n FROM platform.trust_action_invocations
                WHERE outcome='SUCCEEDED' AND execution_principal_kind='AUTOMATION' AND action_id=$1`,
          [UPDATE],
        )
      ).rows[0]!.n,
    );

  return {
    world,
    admin,
    runtime,
    worker,
    connection,
    scope,
    desk,
    ann,
    cora,
    orders,
    probed,
    cause,
    work,
    items,
    act,
    drain,
    start,
    lastAuthority,
    list,
    rows,
    written,
    getItem,
    async close() {
      await desk.close();
      await Promise.all([runtime.end(), worker.end(), admin.end()]);
      await world.close();
    },
  };
}
