// postgres-suite: postgres-115 (estimate 527 s)
/**
 * G13-FILTERED-AGGREGATES on PostgreSQL: work orders with visits that link to
 * them, in two companies. A count of open visits (filtered), the hours of the
 * visits in the 7 days before the order's start (windowed: start - 7 days
 * included, start itself not), and the longest visit (max), read on the get;
 * a validation that the hour limit covers the recent hours, computed in the
 * write with the window as the write leaves it, read under a grant in the
 * order's own company; and a visit write that waits on its order's lock.
 * The declaring release is installed, so release verification proves the
 * rule. Each assertion names the check whose removal reds it
 * (test/evidence/G13-FILTERED-AGGREGATES.expected-red.json).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { escapeIdentifier } from 'pg';

import { registeredSemanticQueryFromPinnedView } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type QueryPolicyNarrowingGateway,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { RecordCreatedTriggerSchema } from '../../packages/canonical-model/src/schemas.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { workflowAutomationPrincipal } from '../../packages/postgres-provider/src/workflow-admission.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowExecution } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { lowerQueryPredicate } from '../../packages/compiler/src/predicate-lowering.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { ObservabilityMetrics } from '../../packages/observability/src/metrics.js';
import {
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  composeServingGateways,
  loadServingRelease,
} from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import {
  LINK,
  LONGEST_VISIT,
  NS,
  o,
  OPEN_VISITS,
  ORDER,
  ORDER_CREATE,
  ORDER_GET,
  ORDER_UPDATE,
  RECENT_HOURS,
  v,
  VISIT,
  VISIT_LIST,
  compileWorkOrders,
  workOrderApplication,
  workOrderAuthored,
  type Authored,
} from '../helpers/filtered-aggregates-fixture.js';
import {
  canonical,
  lockWaiters,
  outcome,
  arrange,
  tableHolding,
  withRental,
} from '../helpers/line-totals-suite.js';
import {
  ALLOWED_LINES,
  h,
  l,
  LINE_COUNT,
  TEMPLATE_FORM,
} from '../helpers/line-totals-fixture.js';
import {
  openComposedApplicationRuntime,
  openCustomizeService,
} from '../../apps/api/src/composition-root.js';
import { draftTemplateBinding } from '../../packages/customization/src/record-template-binding.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

test(
  'G13 aggregates: filtered, windowed and max over a reverse link, own company and live children only; a rule reads the total as the write leaves its window, under a grant in the order company; a visit write waits on its order',
  { timeout: 1_500_000 },
  async () => {
    await withEphemeralPostgres(
      'filtered-aggregates',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the declaring release.
        const compiledApplication = workOrderApplication(
          workOrderAuthored({ rule: true }),
        );
        const runtime = await startRuntime(databaseUrl, 'filtered-aggregates', {
          compiledApplication,
        }).catch((error: unknown) =>
          assert.fail(
            `the declaring release failed to install: ${String(
              (error as { code?: string }).code,
            )} ${(error as Error).message}`,
          ),
        );
        try {
          const world = worldOver(runtime, String(connection.database));
          const south = randomUUID();
          const southCreated = await world.invoke('legal_entity_create', {
            recordId: south,
            values: {
              [`${NS}:field.legal_entity_code`]: 'SOUTH',
              [`${NS}:field.legal_entity_name`]: 'South',
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
              [`${NS}:field.legal_entity_is_default`]: false,
            },
          });
          assert.equal(southCreated.outcome, 'succeeded');
          const order = async (company: string, name: string) => {
            const created = await world.invoke('custom_work_order_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: {
                [o('name')]: name,
                [o('start')]: '2026-03-10',
                [o('hour_limit')]: '100',
              },
            });
            assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
            return created.readBack!;
          };
          const visit = (
            company: string,
            parent: string,
            status: string,
            hours: string,
            date: string,
          ) =>
            world.invoke('custom_visit_create', {
              recordId: randomUUID(),
              legalEntityId: company,
              values: {
                [v('status')]: status,
                [v('hours')]: hours,
                [v('visit_date')]: date,
              },
              relations: { [LINK]: parent },
            });
          const created = async (
            ...args: Parameters<typeof visit>
          ): Promise<{ recordId: string; revision: number }> => {
            const result = await visit(...args);
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return result.readBack!;
          };
          const get = (recordId: string, company: string) =>
            world.runtime.entry.run(manager, (view) =>
              world.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${NS}:query.custom_work_order_get`,
                arguments: {
                  recordId,
                  [`${NS}:parameter.custom_work_order_get_legal_entity_scope`]:
                    company,
                },
              }),
            );
          const totals = async (
            recordId: string,
            company: string = COMPANY,
          ) => {
            const result = await get(recordId, company);
            assert.equal(result.records.length, 1, JSON.stringify(result));
            const values = result.records[0]!.values;
            return [OPEN_VISITS, RECENT_HOURS, LONGEST_VISIT].map((id) =>
              canonical(values[id]),
            );
          };

          const north = await order(COMPANY, 'North job');
          const neighbour = await order(COMPANY, 'North other job');
          const southern = await order(south, 'South job');
          // An empty order: a count and a sum are zero, a max is absent.
          assert.deepEqual(await totals(north.recordId), ['0', '0', null]);

          // From-edge (start - 7 days, included), inside and done, to-edge
          // (start itself, not included), before the window, and archived.
          await created(COMPANY, north.recordId, 'Open', '2', '2026-03-03');
          await created(COMPANY, north.recordId, 'Done', '3', '2026-03-09');
          const edge = await created(
            COMPANY,
            north.recordId,
            'Open',
            '5',
            '2026-03-10',
          );
          await created(COMPANY, north.recordId, 'Open', '7', '2026-03-02');
          const archived = await created(
            COMPANY,
            north.recordId,
            'Open',
            '11',
            '2026-03-05',
          );
          const archive = await world.invoke('custom_visit_archive', {
            recordId: archived.recordId,
            expectedRevision: archived.revision,
          });
          assert.equal(archive.outcome, 'succeeded', JSON.stringify(archive));
          // Another order's visit in the same company, and South's own.
          await created(
            COMPANY,
            neighbour.recordId,
            'Open',
            '13',
            '2026-03-05',
          );
          await created(south, southern.recordId, 'Open', '17', '2026-03-05');
          // A South visit cannot point at North's order at all.
          assert.doesNotMatch(
            await outcome(
              visit(south, north.recordId, 'Open', '19', '2026-03-05'),
            ),
            /"outcome":"succeeded"/u,
            "a South visit linked to North's order",
          );

          const [open, recent, longest] = await totals(north.recordId);
          // Asserted max first: only a counted archived, foreign-order or
          // foreign-company visit moves it (11, 13 or 17 hours).
          assert.equal(
            longest,
            '7',
            "an archived visit, another order's or another company's visit was counted",
          );
          assert.equal(
            recent,
            '5',
            'the window ends were not inclusive and exclusive as declared',
          );
          assert.equal(open, '3', 'the filter was not applied to the count');
          // South's own visit is inside South's window too.
          assert.deepEqual(await totals(southern.recordId, south), [
            '1',
            '17',
            '17',
          ]);

          // The rule: the hour limit covers the recent hours (5).
          const update = (
            record: { recordId: string; revision: number },
            patch: Record<string, string>,
          ) =>
            world.invoke('custom_work_order_update', {
              recordId: record.recordId,
              expectedRevision: record.revision,
              patch,
            });
          let current = north;
          const refused = await outcome(
            update(current, { [o('hour_limit')]: '4' }),
          );
          assert.match(
            refused,
            /MODULE_VALIDATION_REFUSED/u,
            'a limit below the recent hours was accepted',
          );
          const covered = await update(current, { [o('hour_limit')]: '5' });
          assert.equal(covered.outcome, 'succeeded', JSON.stringify(covered));
          current = covered.readBack!;
          // Moving the start moves the window the rule reads: from 03-04 the
          // window is 02-25..03-03, holding the 7 h and 2 h visits (9 h).
          assert.match(
            await outcome(
              update(current, {
                [o('start')]: '2026-03-04',
                [o('hour_limit')]: '8',
              }),
            ),
            /MODULE_VALIDATION_REFUSED/u,
            'the rule read the window as stored, not as the write leaves it',
          );
          // B1 (after the check above, so each mutation reds on its own
          // assertion): moving only the window's end (the start, to 03-04: 9 h in
          // the window) runs the rule, though the limit is unchanged.
          assert.match(
            await outcome(update(current, { [o('start')]: '2026-03-04' })),
            /MODULE_VALIDATION_REFUSED/u,
            "moving the window's end alone did not run the rule",
          );
          const moved = await update(current, {
            [o('start')]: '2026-03-04',
            [o('hour_limit')]: '9',
          });
          assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
          current = moved.readBack!;

          // A visit write waits on its order's lock (a rule reading the
          // total and a visit change are serialized). The holder's NO KEY
          // UPDATE does not block the foreign key's KEY SHARE, only the
          // aggregate's parent lock.
          const table = await tableHolding(pool, north.recordId);
          const holder = await pool.connect();
          let settled: string;
          try {
            await holder.query('BEGIN');
            await holder.query(
              `SELECT 1 FROM north_star_module.${escapeIdentifier(table)} WHERE record_id = $1 FOR NO KEY UPDATE`,
              [north.recordId],
            );
            const changing = outcome(
              world.invoke('custom_visit_update', {
                recordId: edge.recordId,
                expectedRevision: edge.revision,
                patch: { [v('status')]: 'Done' },
              }),
            );
            await lockWaiters(pool, 1).catch(() =>
              assert.fail('a visit change did not wait on its order lock'),
            );
            await holder.query('COMMIT');
            settled = await changing;
          } finally {
            await holder.query('ROLLBACK').catch(() => undefined);
            holder.release();
          }
          assert.match(settled, /"outcome":"succeeded"/u, settled);
          assert.equal((await totals(north.recordId))[0], '2');

          // BATCH-260: a duplicate visit merged into the one that stays leaves
          // the totals of its order, and the merge waits on that order's lock.
          const twice = await order(COMPANY, 'Entered twice');
          const kept = await created(
            COMPANY,
            twice.recordId,
            'Open',
            '4',
            '2026-03-05',
          );
          const duplicate = await created(
            COMPANY,
            twice.recordId,
            'Open',
            '6',
            '2026-03-05',
          );
          assert.deepEqual(await totals(twice.recordId), ['2', '10', '6']);
          const pair = {
            entityId: VISIT,
            duplicateId: duplicate.recordId,
            keepId: kept.recordId,
          };
          const { recordMerges } = world.runtime;
          const shown = await world.runtime.entry.run(manager, (view) =>
            recordMerges.preview(view, pair),
          );
          assert.ok(
            shown.kind === 'preview' && shown.confirmation,
            JSON.stringify(shown),
          );
          const { confirmation } = shown;
          const reader = await pool.connect();
          let merged;
          try {
            await reader.query('BEGIN');
            await reader.query(
              `SELECT 1 FROM north_star_module.${escapeIdentifier(await tableHolding(pool, twice.recordId))} WHERE record_id = $1 FOR NO KEY UPDATE`,
              [twice.recordId],
            );
            const merging = world.runtime.entry.run(manager, (view) =>
              recordMerges.confirm(view, {
                ...pair,
                ...confirmation,
                requestKey: randomUUID(),
              }),
            );
            await lockWaiters(pool, 1).catch(() =>
              assert.fail('a merge did not wait on the lock of its order'),
            );
            assert.deepEqual(await totals(twice.recordId), ['2', '10', '6']);
            await reader.query('COMMIT');
            merged = await merging;
          } finally {
            await reader.query('ROLLBACK').catch(() => undefined);
            reader.release();
          }
          assert.equal(merged.kind, 'merged', JSON.stringify(merged));
          assert.deepEqual(
            await totals(twice.recordId),
            ['1', '4', '4'],
            'a merged duplicate still stands in the totals of its order',
          );

          // Grant in the order's company: the visits' read granted only in
          // South leaves North's total unreadable to the rule and withheld
          // on the page; granted in North, the rule decides again.
          const { tenantId, environmentId } = world.runtime.identity;
          const { permissionId, principalId } = await world.runtime.entry.run(
            manager,
            (view) =>
              Promise.resolve({
                permissionId: registeredSemanticQueryFromPinnedView(
                  view,
                  VISIT_LIST,
                )!.permissionId,
                principalId:
                  trustedContextForRequestRuntimeView(view).principalId,
              }),
          );
          const role = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
             VALUES ($1, $2, $3, 'g13-visit-reader')`,
            [tenantId, environmentId, role],
          );
          // Every existing grant of the visits' read is revoked; one role
          // holds it again, joined below in one company at a time.
          const revoked = await pool.query<{ resource_id: string }>(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                AND revoked_at IS NULL
            RETURNING resource_id`,
            [tenantId, environmentId, permissionId],
          );
          assert.ok(revoked.rowCount);
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants
               (tenant_id, environment_id, role_id, permission_id, resource_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [
              tenantId,
              environmentId,
              role,
              permissionId,
              revoked.rows[0]!.resource_id,
            ],
          );
          const membership = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_memberships
               (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [tenantId, environmentId, membership, principalId, role, south],
          );
          assert.match(
            await outcome(update(current, { [o('hour_limit')]: '1' })),
            /MODULE_VALIDATION_OPERAND_UNREADABLE/u,
            "a grant in another company read the order's total",
          );
          const page = await get(north.recordId, COMPANY);
          assert.ok(
            !Object.hasOwn(page.records[0]!.values, RECENT_HOURS) &&
              page.records[0]!.withheldFieldIds?.includes(RECENT_HOURS),
            `a total over visits the reader cannot read was shown: ${JSON.stringify(page.records[0])}`,
          );
          await pool.query(
            `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
              WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`,
            [tenantId, environmentId, membership, COMPANY],
          );
          assert.match(
            await outcome(update(current, { [o('hour_limit')]: '1' })),
            /MODULE_VALIDATION_REFUSED/u,
            "a grant in the order's own company did not let the rule decide",
          );

          // B3: the visits' read granted in North, but North's company read
          // scope denied: the rule cannot read the visits a get could not
          // show, so a limit that covers them (10 >= 9) is still refused as
          // unreadable; with the scope granted again it is accepted.
          const scopeGrants = await pool.query<{ role_id: string }>(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                AND revoked_at IS NULL
            RETURNING role_id`,
            [tenantId, environmentId, LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID],
          );
          assert.ok(scopeGrants.rowCount);
          assert.match(
            await outcome(update(current, { [o('hour_limit')]: '10' })),
            /MODULE_VALIDATION_OPERAND_UNREADABLE/u,
            "a rule read visits outside the writer's company read scope",
          );
          // The grant key is (role, permission): the revoked rows return.
          await pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                AND role_id = ANY($4::uuid[])`,
            [
              tenantId,
              environmentId,
              LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
              scopeGrants.rows.map((grant) => grant.role_id),
            ],
          );
          const scoped = await update(current, { [o('hour_limit')]: '10' });
          assert.equal(scoped.outcome, 'succeeded', JSON.stringify(scoped));

          // Fix round 2, B3 narrowing (the check's scenario): the writer
          // holds North's read scope and the visits' list; the read ingress's
          // query policy narrowing hides a 5-hour visit. Unnarrowed, 5 h are
          // in the window, so a limit of 4 is refused and 6 would pass.
          const hidden = await order(COMPANY, 'Narrowed job');
          await created(COMPANY, hidden.recordId, 'Hidden', '5', '2026-03-05');
          assert.match(
            await outcome(update(hidden, { [o('hour_limit')]: '4' })),
            /MODULE_VALIDATION_REFUSED/u,
            'the unnarrowed rule did not read the 5-hour visit',
          );
          const narrowedPool = rolePool(databaseUrl, 'north_star_runtime', 2);
          try {
            const context = await trustedContext(world.runtime.identity);
            const narrowed = composeServingGateways(
              narrowedPool,
              narrowedPool,
              context,
              await loadServingRelease(
                narrowedPool,
                context,
                world.runtime.activeReleaseId,
              ),
              new ObservabilityMetrics(),
              {
                providerErrorMappings: [],
                writeInvariants: [],
                localDemoIdentity: true,
                queryPolicyNarrowing: narrowingHiding(
                  workOrderAuthored({ rule: true }),
                  'Hidden',
                ),
              },
            );
            const listed = await world.runtime.entry.run(manager, (view) =>
              narrowed.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: VISIT_LIST,
                arguments: {
                  includeArchived: false,
                  [`${NS}:parameter.custom_visit_list_legal_entity_scope`]:
                    COMPANY,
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
              }),
            );
            assert.ok(listed.records.length > 0, JSON.stringify(listed));
            assert.ok(
              listed.records.every(
                (record) => record.values[v('status')] !== 'Hidden',
              ),
              `the narrowing did not hide the 5-hour visit: ${JSON.stringify(listed.records)}`,
            );
            const page = await world.runtime.entry.run(manager, (view) =>
              narrowed.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: ORDER_GET,
                arguments: {
                  recordId: hidden.recordId,
                  [`${NS}:parameter.custom_work_order_get_legal_entity_scope`]:
                    COMPANY,
                },
              }),
            );
            assert.ok(
              page.records[0]!.withheldFieldIds?.includes(RECENT_HOURS),
              `the narrowed get showed the total: ${JSON.stringify(page.records[0])}`,
            );
            const narrowedUpdate = (limit: string) =>
              world.runtime.entry.run(manager, (view) =>
                narrowed.operationGateway.invoke(
                  view,
                  {
                    schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: ORDER_UPDATE,
                    input: {
                      recordId: hidden.recordId,
                      expectedRevision: hidden.revision,
                      patch: { [o('hour_limit')]: limit },
                    },
                    idempotencyKey: randomUUID(),
                    confirmationGrant: null,
                  },
                  narrowed.operationMediation.issueInvocation(view, 'UI'),
                ),
              );
            // A limit that covers the visible hours but not the hidden visit,
            // and one that covers both: neither may decide on a narrowed read.
            assert.match(
              await outcome(narrowedUpdate('6')),
              /MODULE_VALIDATION_OPERAND_UNREADABLE/u,
              "the rule decided on a total the get withholds under the read ingress's narrowing",
            );
            assert.match(
              await outcome(narrowedUpdate('4')),
              /MODULE_VALIDATION_OPERAND_UNREADABLE/u,
              'a narrowed rule read refused as a decision, not as unreadable',
            );

            // Fix round 4, B3 through a real workflow run (G13-check3): a
            // recordCreated workflow on visits creates a work order with an
            // hour limit of 0, which passes on zero recent hours. Its runs go
            // through the production dispatch path (the fence finds each run
            // RUNNABLE), so each outcome is the rule's. A worker never told
            // the narrowing and one told the read ingress's narrowing refuse
            // UNREADABLE; a worker told "none" decides and the run completes.
            const { tenantId, environmentId } = world.runtime.identity;
            const scope = {
              tenant_id: tenantId,
              environment_id: environmentId,
            };
            const workerPool = rolePool(
              databaseUrl,
              'north_star_workflow_worker',
              2,
            );
            const customization = await openCustomizeService({
              databaseUrl,
              tenantSlug: 'filtered-aggregates',
              compiledApplication: compiledApplication as never,
            });
            try {
              const service = customization.service;
              const activate = async (patch: unknown, reviewed: boolean) => {
                const draft = await service.draft(
                  patch as never,
                  reviewed ? 'conversationalAi' : 'declarativeEditor',
                );
                assert.ok(draft.status === 'drafted', JSON.stringify(draft));
                const approval = await service.approve(
                  draft.patchId,
                  ...(reviewed ? [draft.workflowReviewDigest] : []),
                );
                await service.activate(draft.patchId);
                return approval;
              };
              // The activation approver, whose grants a run intersects with.
              const approval = await activate(
                {
                  kind: 'addField',
                  entity: VISIT,
                  field: { label: 'Note', type: 'text' },
                },
                false,
              );
              const approver = (
                await pool.query<{ approving_human_id: string }>(
                  `SELECT approving_human_id FROM platform.release_approvals
                    WHERE tenant_id = $1 AND environment_id = $2 AND activation_attempt_id = $3`,
                  [tenantId, environmentId, approval.activationAttemptId],
                )
              ).rows[0]!.approving_human_id;
              const operator = await trustedContext({
                tenantId,
                environmentId,
                principalId: approver,
              });
              const workflowId = 'unattended-order';
              const bindings = [
                ['custom_work_order', 'create'],
                ['custom_work_order', 'read'],
                ['custom_visit', 'read'],
              ].map(([type, action]) => ({
                action: action!,
                permissionId: `${NS}:permission.${type}_${action}`,
                resourceId: `${NS}:entity.${type}`,
              }));
              await provisionLocalDemoAuthorization(
                pool,
                {
                  tenantId,
                  environmentId,
                  principalId: workflowAutomationPrincipal(
                    tenantId,
                    environmentId,
                    workflowId,
                  ),
                },
                bindings,
                `g13-workflow-${workflowId}`,
              );
              await provisionLocalDemoAuthorization(
                pool,
                operator,
                bindings,
                'g13-workflow-approver',
              );
              const trigger = RecordCreatedTriggerSchema.parse({
                kind: 'recordCreated',
                triggerVersion: 'v1',
                recordTypeId: VISIT,
              });
              const grants = { queries: [], operations: [ORDER_CREATE] };
              const view = await new PostgresWorkflowGateway(
                narrowedPool,
                INVENTORY_WRITE_INVARIANTS,
              ).loadView(operator);
              const fixtureEvent = {
                type: 'recordCreated' as const,
                eventId: randomUUID(),
                recordTypeId: VISIT,
                recordId: randomUUID(),
                legalEntityId: COMPANY,
              };
              const values = {
                [o('name')]: 'Unattended job',
                [o('start')]: '2026-03-10',
                [o('hour_limit')]: '0',
              };
              const body = `sdk.operation(${JSON.stringify(ORDER_CREATE)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: ${JSON.stringify(values)} });`;
              const bodyDigest = await withTrustedRequestTransaction(
                narrowedPool,
                operator,
                (client) =>
                  storeWorkflowBundle(client, operator, {
                    body,
                    executable: compileWorkflowBody(
                      body,
                      generateWorkflowSdk(
                        view,
                        grants,
                        undefined,
                        undefined,
                        trigger,
                      ),
                    ).executable,
                    authoredBy: operator.principalId,
                    fixtures: [
                      {
                        event: fixtureEvent,
                        effects: [
                          {
                            call: {
                              kind: 'operation',
                              id: ORDER_CREATE,
                              input: {
                                recordId: fixtureEvent.eventId,
                                legalEntityId: COMPANY,
                                values,
                              },
                            },
                            result: {
                              outcome: 'succeeded',
                              readBack: {
                                recordId: fixtureEvent.eventId,
                                revision: 1,
                                values: {},
                              },
                            },
                          },
                        ],
                      } as never,
                    ],
                  }),
              );
              await activate(
                {
                  kind: 'saveWorkflow',
                  workflow: {
                    schemaVersion: 'v6',
                    workflowId,
                    trigger,
                    bodyDigest,
                    grants,
                  },
                },
                true,
              );
              // One visit (one run) per worker.
              const triggering = await order(COMPANY, 'Triggering job');
              const visits = {
                unstated: await created(
                  COMPANY,
                  triggering.recordId,
                  'Open',
                  '1',
                  '2026-03-20',
                ),
                narrowed: await created(
                  COMPANY,
                  triggering.recordId,
                  'Open',
                  '1',
                  '2026-03-20',
                ),
                none: await created(
                  COMPANY,
                  triggering.recordId,
                  'Open',
                  '1',
                  '2026-03-20',
                ),
              };
              await new PostgresWorkflowConsumer(workerPool).claim(scope);
              const settle = async (
                visitId: string,
                narrowing: QueryPolicyNarrowingGateway | null | undefined,
              ) => {
                const runId = (
                  await pool.query<{ run_id: string }>(
                    `SELECT r.run_id FROM platform.workflow_runs AS r
                       JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
                      WHERE i.tenant_id = $1 AND i.workflow_id = $2 AND i.trigger_record_id = $3`,
                    [tenantId, workflowId, visitId],
                  )
                ).rows[0]?.run_id;
                assert.ok(runId, 'the visit started no workflow run');
                const execution = new PostgresWorkflowExecution(
                  workerPool,
                  narrowedPool,
                  new PostgresWorkflowGateway(
                    narrowedPool,
                    INVENTORY_WRITE_INVARIANTS,
                    narrowing,
                  ),
                );
                let row = { status: 'RUNNABLE', reason: null as string | null };
                for (
                  let step = 0;
                  step < 4 && row.status === 'RUNNABLE';
                  step += 1
                ) {
                  await execution.step(scope, runId);
                  row = (
                    await pool.query<{ status: string; reason: string | null }>(
                      'SELECT status, reason FROM platform.workflow_runs WHERE run_id = $1',
                      [runId],
                    )
                  ).rows[0]!;
                }
                return row.reason === null
                  ? row.status
                  : `${row.status}:${row.reason}`;
              };
              assert.equal(
                await settle(visits.unstated.recordId, undefined),
                'QUARANTINED:MODULE_VALIDATION_OPERAND_UNREADABLE',
                'an interpreter never told the narrowing read the total as unnarrowed',
              );
              assert.equal(
                await settle(
                  visits.narrowed.recordId,
                  narrowingHiding(workOrderAuthored({ rule: true }), 'Hidden'),
                ),
                'QUARANTINED:MODULE_VALIDATION_OPERAND_UNREADABLE',
                "a workflow rule decided on a total the read ingress's narrowing withholds",
              );
              assert.equal(
                await settle(visits.none.recordId, null),
                'COMPLETED',
                'a workflow worker told "none" did not decide the rule',
              );
            } finally {
              await customization.close();
              await workerPool.end();
            }

            // Fix round 4, narrowing default (G13-check3): the terminal
            // agent's composition is given no narrowing configuration, so it
            // leaves the narrowing unstated and never states "none" beside a
            // server that narrows. Its create with an hour limit of 0 (which
            // would pass on zero recent hours) refuses with exactly
            // UNREADABLE; this fixture deployment, configured "none", decides.
            const unattended = (recordId: string) => ({
              schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
              operationId: ORDER_CREATE,
              input: {
                recordId,
                legalEntityId: COMPANY,
                values: {
                  [o('name')]: 'Terminal job',
                  [o('start')]: '2026-03-10',
                  [o('hour_limit')]: '0',
                },
              },
              idempotencyKey: randomUUID(),
              confirmationGrant: null,
            });
            const terminal = await openComposedApplicationRuntime({
              compiledApplication: compiledApplication as never,
              databaseUrl,
              tenantSlug: 'filtered-aggregates',
            });
            try {
              const refused = await terminal.entry
                .run(manager, (view) =>
                  terminal.operationGateway.invoke(
                    view,
                    unattended(randomUUID()),
                    terminal.operationMediation.issueInvocation(view, 'AGENT'),
                  ),
                )
                .then(
                  (result) => JSON.stringify(result),
                  (error: Error & { code?: string }) => String(error.code),
                );
              assert.equal(
                refused,
                'MODULE_VALIDATION_OPERAND_UNREADABLE',
                'a composition given no narrowing configuration stated "none"',
              );
            } finally {
              await terminal.close();
            }
            const configured = await world.runtime.entry.run(manager, (view) =>
              world.runtime.operationGateway.invoke(
                view,
                unattended(randomUUID()),
                world.runtime.operationMediation.issueInvocation(view, 'AGENT'),
              ),
            );
            assert.equal(
              configured.outcome,
              'succeeded',
              JSON.stringify(configured),
            );
          } finally {
            await narrowedPool.end();
          }
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

/**
 * Fix round 2 (B3): a read-ingress query policy narrowing that hides the
 * visits with one status and narrows nothing else (every other query keeps
 * all its rows).
 */
function narrowingHiding(
  authored: Authored,
  status: string,
): QueryPolicyNarrowingGateway {
  const revision = normalizeApplicationPackage({
    ...authored,
    package: { ...authored.package, provenance: 'firstParty' },
  });
  const contribution = (
    entityId: string,
    filter: Record<string, unknown>,
    columns: readonly string[],
  ) => ({
    filter,
    filterPlan: lowerQueryPredicate(filter as never, entityId, revision, {
      entities: [
        {
          entityId,
          columns: columns.map((fieldId) => ({
            canonicalFieldId: fieldId,
            physicalName: physicalNameFor('column', fieldId),
          })),
          indexes: [],
        },
      ],
    } as never),
  });
  const node = { schemaVersion: 'v6' } as const;
  return {
    async narrow({ definition }) {
      return definition.queryId === VISIT_LIST
        ? contribution(
            VISIT,
            {
              ...node,
              kind: 'fieldComparisonPredicate',
              field: {
                ...node,
                kind: 'fieldReference',
                targetId: v('status'),
              },
              operator: 'notEquals',
              value: { ...node, kind: 'textValue', value: status },
            },
            [v('status')],
          )
        : contribution(
            definition.sourceEntityId,
            { ...node, kind: 'booleanPredicate', value: true },
            [],
          );
    },
  };
}

/** Fix round 2 (B5): a count of the visits whose units are present. */
const COUNTED_UNITS = o('counted_units');
function unitsAuthored(): Authored {
  const authored = workOrderAuthored({
    units: true,
    patches: [
      {
        kind: 'addField',
        entity: ORDER,
        field: { label: 'Visit allowance', type: 'number' },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: ORDER,
        value: {
          kind: 'total',
          label: 'Counted units',
          relationId: LINK,
          operator: 'count',
          where: [{ fieldId: v('units'), operator: 'present' }],
        },
      },
    ],
  });
  const node = { schemaVersion: 'v6' } as const;
  const field = (fieldId: string) => ({
    ...node,
    kind: 'field',
    fieldId,
    select: 'value',
  });
  authored.formulaRules = [
    ...((authored.formulaRules as unknown[] | undefined) ?? []),
    {
      kind: 'validationRule',
      ...node,
      ruleId: `${NS}:rule.custom_work_order_allowance_covers_units`,
      targetId: ORDER,
      boundOperationIds: [ORDER_CREATE, ORDER_UPDATE],
      trigger: { kind: 'afterDefaultsOrChangedFields', ...node },
      absence: { kind: 'validationThreeValued', ...node },
      effect: 'refuse',
      existingRecords: 'grandfather',
      message: 'The visit allowance is below the visits with units.',
      fieldAnchors: [o('visit_allowance')],
      predicate: {
        ...node,
        kind: 'comparison',
        operator: 'greaterThanOrEqual',
        left: field(o('visit_allowance')),
        right: field(COUNTED_UNITS),
      },
    },
  ];
  return authored;
}

test(
  'G13 fix round 2 B5: a stored whole number outside the evaluator bound is never counted, even by a present-only filter; the rule refuses as malformed and the get refuses the total',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'filtered-aggregates-bound',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await startRuntime(
          databaseUrl,
          'filtered-aggregates-bound',
          { compiledApplication: workOrderApplication(unitsAuthored()) },
        );
        try {
          const world = worldOver(runtime, String(connection.database));
          const created = await world.invoke('custom_work_order_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [o('name')]: 'Bounded job',
              [o('start')]: '2026-03-10',
              [o('hour_limit')]: '100',
              [o('visit_allowance')]: '5',
            },
          });
          assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
          const job = created.readBack!;
          const visited = await world.invoke('custom_visit_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [v('status')]: 'Open',
              [v('hours')]: '1',
              [v('visit_date')]: '2026-03-05',
              [v('units')]: '7',
            },
            relations: { [LINK]: job.recordId },
          });
          assert.equal(visited.outcome, 'succeeded', JSON.stringify(visited));
          const update = (allowance: string) =>
            world.invoke('custom_work_order_update', {
              recordId: job.recordId,
              expectedRevision: job.revision,
              patch: { [o('visit_allowance')]: allowance },
            });
          // The rule reads the count: one visit with units is over 0.
          assert.match(
            await outcome(update('0')),
            /MODULE_VALIDATION_REFUSED/u,
            'the rule did not read the count of visits with units',
          );
          // The visit's units become a 41-digit whole number, outside the
          // evaluator's 40-character bound.
          await pool.query(
            `UPDATE north_star_module.${escapeIdentifier(physicalNameFor('table', VISIT))}
                SET ${escapeIdentifier(physicalNameFor('column', v('units')))} = $2::numeric
              WHERE record_id = $1`,
            [visited.readBack!.recordId, `1${'0'.repeat(40)}`],
          );
          assert.match(
            await outcome(update('1')),
            /MODULE_VALIDATION_OPERAND_MALFORMED/u,
            'a present-only filter counted a stored whole number outside the evaluator bound',
          );
          await assert.rejects(
            world.runtime.entry.run(manager, (view) =>
              world.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: ORDER_GET,
                arguments: {
                  recordId: job.recordId,
                  [`${NS}:parameter.custom_work_order_get_legal_entity_scope`]:
                    COMPANY,
                },
              }),
            ),
            (error: Error & { code?: string }) =>
              error.code === 'MODULE_ROLLUP_VALUE_MALFORMED',
            'the get counted a stored whole number outside the evaluator bound',
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

test(
  'G13 fix round B2: a templated create whose member and entered lines exceed its allowed lines is refused before commit; within them it commits and counts both',
  { timeout: 900_000 },
  async () => {
    await withRental(
      'filtered-aggregates-template',
      { template: true, maximumLines: 200, lineCount: true },
      async (world, _pool, install) => {
        // The binding is activated through the Customize service, whose
        // admission has the verifier connection template verification needs.
        const opened = await openCustomizeService({
          databaseUrl: install.databaseUrl,
          tenantSlug: 'filtered-aggregates-template',
          compiledApplication: install.compiledApplication as never,
        });
        try {
          const offers = (await opened.service.targets()).templateBindings!;
          const offer = offers.find(
            (entry) => entry.frame.formId === TEMPLATE_FORM,
          );
          assert.ok(offer, 'the rental form offers no template binding');
          const drafted = await opened.service.draft(
            draftTemplateBinding(offers, {
              formId: TEMPLATE_FORM,
              contextId: null,
              required: false,
              lifecycle: 'active',
              fields: offer.columns.map((column) => ({
                fieldId: column.fieldId,
                copyEligible: true,
              })),
            }),
            'visualBuilder',
          );
          assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
          await opened.service.approve(drafted.patchId);
          await opened.service.activate(drafted.patchId);
        } finally {
          await opened.close();
        }
        const library = world.runtime.recordTemplates;
        const run = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
          world.runtime.entry.run(manager, work);
        const target = { company: COMPANY, form: TEMPLATE_FORM };
        const review = await run((view) =>
          library.review(view, target, null, 0, {
            version: 1,
            label: 'Standard hire',
            columns: [{ fieldId: l('item'), caption: 'Item' }],
            members: [
              {
                key: 'delivery',
                kind: 'row',
                caption: 'Delivery',
                cells: { [l('item')]: 'Delivery' },
              },
            ],
          }),
        );
        const published = await run((view) =>
          library.publish(view, review.reviewId, review.digest),
        );
        await run((view) =>
          library.assign(view, target, 'wholeType', 0, published.revisionId),
        );
        // One template member and one entered line: two lines.
        const create = async (allowed: string) => {
          const input = {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            relations: {},
            values: {
              [h('name')]: `Templated hire ${allowed}`,
              [h('currency')]: 'USD',
              [ALLOWED_LINES]: allowed,
            },
            templateLines: [
              {
                recordId: randomUUID(),
                values: {
                  [l('item')]: 'Excavator',
                  [l('days')]: '2',
                  [l('daily_rate')]: '15',
                },
              },
            ],
          };
          const key = randomUUID();
          await run((view) =>
            library.prepareCreate(view, TEMPLATE_FORM, key, input),
          );
          return {
            input,
            result: world.invoke('custom_rental_contract_create', input, {
              idempotencyKey: key,
            }),
          };
        };
        const over = await create('1');
        assert.match(
          await outcome(over.result),
          /^MODULE_VALIDATION_REFUSED /u,
          'a create with two lines committed under one allowed line',
        );
        const within = await create('2');
        const committed = await within.result;
        assert.equal(committed.outcome, 'succeeded', JSON.stringify(committed));
        const page = await arrange(world).header(within.input.recordId);
        assert.equal(
          canonical(page.values[LINE_COUNT]),
          '2',
          JSON.stringify(page),
        );
      },
    );
  },
);

test('G13 fix round B6: a count of inventory movements (which the posting writer inserts itself) never reaches an install: the release refuses to compile', () => {
  const authored = workOrderAuthored();
  (authored.rollups as Record<string, unknown>[]).push({
    schemaVersion: 'v6',
    fieldId: `${NS}:field.inventory_transaction_line_movement_count`,
    entityId: `${NS}:entity.inventory_transaction_line`,
    label: 'Movements',
    relationId: `${NS}:relation.inventory_movement_transaction_line`,
    operator: 'count',
    maximumLines: 1,
    materialize: 'onRead',
  });
  const compiled = compileWorkOrders(authored);
  assert.ok(compiled.status === 'failed', 'a movement count compiled');
  assert.match(
    JSON.stringify(compiled.diagnostics),
    /records the server writes itself/u,
  );
});

test('G13 fix round 2 B6: the six Inventory capability operations moved to Sales (same capability and write targets) still leave a movement count refused at compile', () => {
  const authored = workOrderAuthored();
  type Operation = {
    effect?: { kind?: string };
    module: { targetId: string };
  };
  const moved = (authored.operations as Operation[]).filter(
    (operation) =>
      operation.effect?.kind === 'registeredCapabilityEffect' &&
      operation.module.targetId === `${NS}:module.inventory`,
  );
  assert.equal(
    moved.length,
    6,
    'the Inventory module declares six capability operations',
  );
  for (const operation of moved)
    operation.module = { ...operation.module, targetId: `${NS}:module.sales` };
  (authored.rollups as Record<string, unknown>[]).push({
    schemaVersion: 'v6',
    fieldId: `${NS}:field.inventory_transaction_line_movement_count`,
    entityId: `${NS}:entity.inventory_transaction_line`,
    label: 'Movements',
    relationId: `${NS}:relation.inventory_movement_transaction_line`,
    operator: 'count',
    maximumLines: 1,
    materialize: 'onRead',
  });
  const compiled = compileWorkOrders(authored);
  assert.ok(
    compiled.status === 'failed',
    'moving the capability operations to another module let a movement count compile',
  );
  assert.match(
    JSON.stringify(compiled.diagnostics),
    /records the server writes itself/u,
  );
});

test('G13 fix round 3 B6: receipts moved to Catalog still reference a server-written order line, so a receipt count on the order line is refused at compile', () => {
  const authored = workOrderAuthored();
  type Entity = { entityId: string; module: { targetId: string } };
  const receiptEntities = new Set(
    ['goods_receipt', 'goods_receipt_line'].map(
      (name) => `${NS}:entity.${name}`,
    ),
  );
  const moved = (authored.entities as Entity[]).filter((entity) =>
    receiptEntities.has(entity.entityId),
  );
  assert.equal(moved.length, receiptEntities.size);
  // The owned lines and their receipt share a module. The capability writers
  // stay in Purchasing, and receipt lines still reference the order line.
  const catalog = { ...moved[0]!.module, targetId: `${NS}:module.catalog` };
  for (const [index, entity] of moved.entries())
    Object.assign(entity, { module: catalog, orderKey: 70 + index * 10 });
  type Owned = { module: { targetId: string } };
  for (const query of authored.queries as (Owned & {
    sourceEntity: { targetId: string };
  })[])
    if (receiptEntities.has(query.sourceEntity.targetId))
      query.module = catalog;
  for (const operation of authored.operations as (Owned & {
    effect?: { entity?: { targetId: string } };
  })[])
    if (receiptEntities.has(operation.effect?.entity?.targetId ?? ''))
      operation.module = catalog;
  for (const surface of authored.surfaces as (Owned & { surfaceId: string })[])
    if (surface.surfaceId.startsWith(`${NS}:surface.goods_receipt_`))
      surface.module = catalog;
  const baseline = compileWorkOrders(authored);
  assert.equal(
    baseline.status,
    'compiled',
    JSON.stringify(baseline.diagnostics),
  );
  (authored.rollups as Record<string, unknown>[]).push({
    schemaVersion: 'v6',
    fieldId: `${NS}:field.purchase_order_line_receipt_count`,
    entityId: `${NS}:entity.purchase_order_line`,
    label: 'Receipts',
    relationId: `${NS}:relation.goods_receipt_line_order_line`,
    operator: 'count',
    maximumLines: 1,
    materialize: 'onRead',
  });
  const compiled = compileWorkOrders(authored);
  assert.ok(
    compiled.status === 'failed',
    'a receipt count over a reference into a server-written order line compiled',
  );
  assert.match(
    JSON.stringify(compiled.diagnostics),
    /records the server writes itself/u,
  );
});
