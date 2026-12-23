// postgres-suite: postgres-258 (estimate 75 s)
/**
 * DAILY-STEP end to end on the seeded release: the run lists due records through
 * the application's own query gateway and changes each one through its operation
 * gateway, as the schedule's robot. The due reader and the step are this test's;
 * no real kind of work exists.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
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
import { f, ids, NAMES, op, q } from '../agent/arrange.js';
import { recurrence, TEST_DAILY_KIND } from '../helpers/daily-step.js';
import {
  decisionDesk,
  giveRole,
  signedIn,
} from '../helpers/standing-authority.js';

const ROLE = 'local-demo-full-release';
const UPDATE = op('purchase_order_update');
const NOTE = 'Looked at by the daily run';

test('the daily run works through the application’s own gateways, in its company, once per record', async (t) => {
  await withAgentWorlds('daily-step-run', async (worlds) => {
    const world = await worlds.fresh('daily-step-run');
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
    try {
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
      for (let n = 0; n < 4; n += 1)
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
      const nameOf = (work: Promise<unknown>) =>
        work.then(
          () => 'ok',
          (error: unknown) => (error instanceof Error ? error.name : 'error'),
        );
      const probed: Record<string, string> = {};
      /** X: an order whose note is not the run's. Y: write that note. */
      const work: DailyWork = {
        kind: TEST_DAILY_KIND,
        due: {
          async read({ view, companyId, after }) {
            probed.otherCompany = await nameOf(listOrders(view, randomUUID()));
            const due = (await listOrders(view, companyId))
              .filter((o) => o.values[f('purchase_order_notes')] !== NOTE)
              .map(({ recordId }) => ({ recordId, because: 'no note yet' }))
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
      const drain = (does: DailyAct = act) =>
        drainDailyItems(items, {
          works: [work],
          act: does,
          words: dailyRefusalWords,
          passBudgetMs: 60_000,
        });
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
        const authority = await new PostgresStandingAuthorities(
          runtime,
        ).prepare(owner.context, {
          companyId: COMPANY,
          scheduleId,
          scheduleRevision: 1,
          allowed: [entry(UPDATE), entry(op('item_update')), ...reads],
        });
        await desk.sign(owner, COMPANY, authority);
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

      const scheduleId = await start(ann);
      await t.test(
        'it lists its company’s records and changes each once, a lost answer included',
        async () => {
          await list(scheduleId, '2027-05-03');
          const listed = await rows(scheduleId);
          assert.deepEqual(
            listed
              .map(({ record }) => record)
              .filter((r) => orders.includes(r)),
            orders,
          );
          assert.equal(
            probed.otherCompany,
            'SemanticQueryPolicyDeniedError',
            'another company’s records are not read, so never listed',
          );
          let lost = false;
          await assert.rejects(
            drain(async (view, request) => {
              const done = await act(view, request);
              if (lost) return done;
              lost = true;
              throw Object.assign(new Error('read ECONNRESET'), {
                code: 'ECONNRESET',
              });
            }),
            AggregateError,
          );
          assert.equal(await written(), listed.length);
          await admin.query(
            "UPDATE platform.daily_items SET lease_until=clock_timestamp()-interval '1 second' WHERE state='claimed'",
          );
          assert.equal((await drain()).done, 1);
          assert.equal(await written(), listed.length, 'the receipt was found');
          assert.ok(
            (await rows(scheduleId)).every(({ state }) => state === 'done'),
          );
          for (const recordId of orders) {
            const order = await world.read('purchase_order', recordId);
            assert.equal(order.values[f('purchase_order_notes')], NOTE);
            assert.equal(order.revision, 2);
          }
        },
      );

      await t.test('the next day finds nothing', async () => {
        const before = (await rows(scheduleId)).length;
        await list(scheduleId, '2027-05-04');
        assert.equal((await rows(scheduleId)).length, before);
      });

      await t.test(
        'a record of no company is read as its holder may, and never written',
        async () => {
          const seen: Record<string, string> = {};
          for (const [who, owner] of [
            ['ann', ann],
            ['cora', cora],
          ] as const) {
            await world.invoke('purchase_order_update', {
              recordId: orders[0]!,
              expectedRevision: (await world.read('purchase_order', orders[0]!))
                .revision,
              patch: { [f('purchase_order_notes')]: `for ${who}` },
            });
            const schedule = await start(owner);
            await list(schedule, '2027-05-03');
            assert.equal((await rows(schedule)).length, 1);
            await drain(async (view) => {
              seen[`${who} reads`] = await nameOf(getItem(view));
              seen[`${who} lists companies`] = await nameOf(
                world.runtime.queryGateway.invoke(view as never, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: q('legal_entity_list'),
                  arguments: { includeArchived: false },
                }),
              );
              seen[`${who} writes`] = await nameOf(
                act(view, {
                  operationId: op('item_update'),
                  input: {
                    recordId: ids().notebook,
                    expectedRevision: 1,
                    patch: { [f('item_name')]: 'Changed' },
                  },
                  idempotencyKey: randomUUID(),
                }),
              );
              return { succeeded: true, result: {} };
            });
          }
          assert.deepEqual(seen, {
            'ann reads': 'SemanticQueryPolicyDeniedError',
            'ann lists companies': 'SemanticQueryPolicyDeniedError',
            'ann writes': 'SemanticOperationPolicyDeniedError',
            'cora reads': 'ok',
            'cora lists companies': 'SemanticQueryPolicyDeniedError',
            'cora writes': 'SemanticOperationPolicyDeniedError',
          });
          const item = await admin.query<{ n: string }>(
            "SELECT count(*) AS n FROM platform.trust_action_invocations WHERE action_id=$1 AND outcome='SUCCEEDED' AND execution_principal_kind='AUTOMATION'",
            [op('item_update')],
          );
          assert.equal(item.rows[0]!.n, '0', NAMES.notebook);
        },
      );
    } finally {
      await desk.close();
      await Promise.all([runtime.end(), worker.end(), admin.end()]);
      await world.close();
    }
  });
});
