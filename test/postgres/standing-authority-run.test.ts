// postgres-suite: postgres-283 (estimate 106 s)
/**
 * SCHED-3A end to end: a leased occurrence acts through the application's own
 * gateways on the seeded release. The robot has no rights; what it may do is its
 * holder's live rights cut to the signed list and the company. No real kind of
 * work exists: the test leases the test-only kind and drives the gateways itself.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import {
  currentPolicyBindingsFromPermissions,
  PostgresCurrentPolicyGateway,
} from '../../packages/postgres-provider/src/current-policy.js';
import {
  readsOnHeldConnection,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import { PostgresSchedules } from '../../packages/postgres-provider/src/schedules.js';
import {
  PostgresStandingAuthorities,
  standingRunEntry,
  type StandingAuthorityEntry,
} from '../../packages/postgres-provider/src/standing-authority.js';
import {
  authorizeCurrentPolicy,
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { scheduleRecurrenceFrom } from '../../packages/runtime/src/schedule-work.js';
import { QUERY_POLICY_INPUT_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, withAgentWorlds } from '../agent/agent-world.js';
import { f, ids, op } from '../agent/arrange.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import {
  dailyAtRecurrence,
  TEST_RECORD_KIND,
} from '../helpers/schedule-test-kind.js';
import {
  decisionDesk,
  giveRole,
  leaseOccurrence,
  signedIn,
} from '../helpers/standing-authority.js';

const ROLE = 'local-demo-full-release';
const CREATE = op('purchase_order_create');

test('a leased occurrence acts through the gateways for its holder, within its list, and never past a step that needs a person', async (t) => {
  await withAgentWorlds('standing-authority-run', async (worlds) => {
    const world = await worlds.fresh('standing-authority-run');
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
      const ann = await signedIn(admin, scope);
      await giveRole(admin, scope, ann.principalId, ROLE, COMPANY);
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
            /permission\.(?:purchase_order|party|item)_read$/u.test(
              g.permission,
            ),
        )
        .map((g): StandingAuthorityEntry => ({ operation: null, ...g }));
      // A person must confirm each of these; Ann holds them and lists them.
      const confirmed = catalog.filter(
        (o) =>
          o.lifecycle === 'active' &&
          o.confirmation === 'humanRequired' &&
          grants.some((g) => g.permission === o.permissionId),
      );
      const effectOf = (o: (typeof catalog)[number]) =>
        JSON.stringify(o.effect);
      const engines = ['inventory', 'ledger', 'openitem'].flatMap((engine) => {
        const found = confirmed.find((o) =>
          effectOf(o).includes(`northstar.${engine}:capability.`),
        );
        return found ? [found] : [];
      });
      assert.ok(engines.length > 0, 'the release has engine steps to refuse');

      const schedules = new PostgresSchedules(
        runtime,
        scheduleRecurrenceFrom(
          dailyAtRecurrence,
          (date) => date.getTime(),
          (instant) => new Date(instant),
        ),
        [TEST_RECORD_KIND],
      );
      const authorities = new PostgresStandingAuthorities(runtime);
      const policy = new PostgresCurrentPolicyGateway(runtime, []);
      const start = async () => {
        const scheduleId = randomUUID();
        await schedules.save(ann.context, {
          companyId: COMPANY,
          scheduleId,
          kind: TEST_RECORD_KIND,
          rule: { at: '08:00', start: '2026-01-01' },
          payload: {},
          expectedRevision: 0,
        });
        const authority = await authorities.prepare(ann.context, {
          companyId: COMPANY,
          scheduleId,
          scheduleRevision: 1,
          allowed: [
            entry(CREATE),
            ...engines.map((o) => entry(o.operationId)),
            ...reads,
          ],
        });
        await desk.sign(ann, COMPANY, authority);
        const occurrence = await leaseOccurrence(
          admin,
          worker,
          scope,
          scheduleId,
        );
        return {
          authority,
          entry: standingRunEntry(runtime, worker, policy, occurrence),
        };
      };
      const invoke = (
        view: RequestRuntimeView,
        operationId: string,
        input: ImmutableJsonValue,
        confirmationGrant: string | null = null,
      ) =>
        world.runtime.operationGateway.invoke(
          view as never,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: randomUUID(),
            confirmationGrant,
          },
          world.runtime.operationMediation.issueInvocation(
            view as never,
            'SYSTEM',
          ),
        );
      const order = (company: string = COMPANY) => ({
        recordId: randomUUID(),
        legalEntityId: company,
        values: {
          [f('purchase_order_supplier_party_id')]: ids().cascade,
          [f('purchase_order_order_date')]: new Date().toISOString(),
          [f('purchase_order_currency')]: 'CAD',
        },
        relations: {},
      });
      const DENIED = 'SemanticOperationPolicyDeniedError';
      const outcome = (work: Promise<{ outcome: string }>) =>
        work.then(
          (result) => result.outcome,
          (error: unknown) =>
            error instanceof Error ? error.name : String(error),
        );
      const recorded = async (robot: string) =>
        (
          await admin.query<Record<string, string | null>>(
            `SELECT i.outcome, i.action_id, i.execution_principal_kind AS kind, i.initiating_human_id AS initiating,
                    i.approving_human_id AS approving, i.delegation_id AS authority, i.delegating_principal_id AS delegator,
                    d.execution_principal_kind AS document
               FROM platform.trust_action_invocations i LEFT JOIN platform.trust_business_change_documents d
                 USING (tenant_id, environment_id, invocation_id)
              WHERE i.execution_principal_id=$1 ORDER BY i.recorded_at`,
            [robot],
          )
        ).rows;

      await t.test(
        'it creates a record, recorded as AUTOMATION for its holder',
        async () => {
          const run = await start();
          const input = order();
          const robot = await run.entry.run({}, async (view) => {
            const result = await invoke(view, CREATE, input);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return view.principalId;
          });
          assert.deepEqual(await recorded(robot), [
            {
              outcome: 'SUCCEEDED',
              action_id: CREATE,
              kind: 'AUTOMATION',
              initiating: ann.principalId,
              approving: null,
              authority: run.authority,
              delegator: ann.principalId,
              document: 'AUTOMATION',
            },
          ]);
          assert.equal(
            (await world.read('purchase_order', input.recordId)).recordId,
            input.recordId,
          );
          const { rows } = await admin.query(
            'SELECT 1 FROM platform.current_policy_memberships WHERE principal_id=$1',
            [robot],
          );
          assert.equal(
            rows.length,
            0,
            'the robot has no membership of its own',
          );
        },
      );

      await t.test(
        'BATCH-257: a decision inside its own transaction is live, on the connection it holds',
        async () => {
          const run = await start();
          const read = reads.find(({ permission }) =>
            permission.endsWith('permission.purchase_order_read'),
          )!;
          const decides = new PostgresCurrentPolicyGateway(
            runtime,
            currentPolicyBindingsFromPermissions([
              {
                action: 'read',
                permissionId: read.permission,
                resource: { targetId: read.resource },
              },
            ]),
          );
          // Ending it needs a connection of its own: the run holds the only one.
          const elsewhere = new pg.Pool({
            ...connection,
            user: 'north_star_runtime',
          });
          try {
            await run.entry.run({}, async (view) => {
              const context = trustedContextForRequestRuntimeView(view);
              const decide = async () =>
                (
                  await authorizeCurrentPolicy(decides, view, read.permission, {
                    arguments: { legalEntityId: COMPANY },
                    kind: 'registeredSemanticQueryPolicyInput',
                    queryId: 'northstar.app:query.purchase_order_get',
                    requestId: view.requestId,
                    schemaVersion: QUERY_POLICY_INPUT_VERSION,
                  })
                ).decision;
              const answers = await onPoolOfOne(
                'a decision of a scheduled run inside its transaction',
                () =>
                  withTrustedRequestTransaction(runtime, context, (client) =>
                    readsOnHeldConnection(
                      runtime,
                      context,
                      client,
                      async () => {
                        const before = await decide();
                        assert.ok(
                          await new PostgresStandingAuthorities(elsewhere).end(
                            ann.context,
                            run.authority,
                          ),
                        );
                        return [before, await decide()];
                      },
                    ),
                  ),
              );
              assert.deepEqual(
                answers,
                ['ALLOW', 'DENY'],
                'an ended authority still decided',
              );
            });
          } finally {
            await elsewhere.end();
          }
        },
      );

      await t.test(
        'an operation Ann holds but did not list, and another company, are refused',
        async () => {
          const run = await start();
          await run.entry.run({}, async (view) => {
            const unlisted = op('purchase_order_line_create');
            assert.ok(
              grants.some((g) => g.permission === entry(unlisted).permission),
            );
            assert.equal(
              await outcome(
                invoke(view, unlisted, {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: {},
                  relations: {},
                }),
              ),
              DENIED,
            );
            assert.equal(
              await outcome(invoke(view, CREATE, order(randomUUID()))),
              DENIED,
            );
          });
        },
      );

      await t.test(
        'no step that needs a person runs: none can be confirmed, and a person’s own token is no use',
        async () => {
          const run = await start();
          await run.entry.run({}, async (view) => {
            for (const { operationId } of confirmed)
              assert.throws(
                () =>
                  world.runtime.operationMediation.issueConfirmationGrant(
                    view as never,
                    operationId,
                    { recordId: randomUUID(), expectedRevision: 1 },
                  ),
                { name: 'SemanticOperationConfirmationRequiredError' },
                operationId,
              );
            const input = { recordId: randomUUID(), expectedRevision: 1 };
            const token = await world.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (person) => {
                const plain = confirmed.find((o) => {
                  try {
                    world.runtime.operationMediation.issueConfirmationGrant(
                      person,
                      o.operationId,
                      input,
                    );
                    return true;
                  } catch {
                    return false;
                  }
                })!;
                return {
                  operationId: plain.operationId,
                  grant:
                    world.runtime.operationMediation.issueConfirmationGrant(
                      person,
                      plain.operationId,
                      input,
                    ),
                };
              },
            );
            assert.equal(
              await outcome(
                invoke(view, token.operationId, input, token.grant),
              ),
              'SemanticOperationConfirmationStaleError',
            );
            for (const { operationId } of engines)
              assert.equal(
                await outcome(invoke(view, operationId, input)),
                'SemanticOperationConfirmationRequiredError',
                operationId,
              );
          });
        },
      );

      await t.test(
        'a right lost after the request began is refused, never answered from an earlier read',
        async () => {
          const run = await start();
          const robot = await run.entry.run({}, async (view) => {
            assert.equal(
              (await invoke(view, CREATE, order())).outcome,
              'succeeded',
            );
            // The remembered stop is off, so only the live read can refuse.
            await admin.query(
              'ALTER TABLE platform.current_policy_permission_grants DISABLE TRIGGER standing_suspend_lapsed',
            );
            await admin.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1',
              [entry(CREATE).permission],
            );
            assert.equal(
              await outcome(invoke(view, CREATE, order())),
              DENIED,
              'the same request keeps no right the holder lost',
            );
            return view.principalId;
          });
          // The refusal itself is on record, attributed the same way.
          const denied = (await recorded(robot)).filter(
            (row) => row.outcome !== 'SUCCEEDED',
          );
          assert.ok(denied.length > 0, 'the refusal is recorded');
          assert.ok(
            denied.every(
              (row) =>
                row.kind === 'AUTOMATION' && row.initiating === ann.principalId,
            ),
          );
        },
      );
    } finally {
      await desk.close();
      await Promise.all([runtime.end(), worker.end(), admin.end()]);
      await world.close();
    }
  });
});
