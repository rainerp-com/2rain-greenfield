"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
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
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_query_gateway_js_2 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_execution_js_1 = require("../../packages/postgres-provider/src/workflow-execution.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const predicate_lowering_js_1 = require("../../packages/compiler/src/predicate-lowering.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const metrics_js_1 = require("../../packages/observability/src/metrics.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const filtered_aggregates_fixture_js_1 = require("../helpers/filtered-aggregates-fixture.js");
const line_totals_suite_js_1 = require("../helpers/line-totals-suite.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const record_template_binding_js_1 = require("../../packages/customization/src/record-template-binding.js");
const postgres_js_1 = require("../helpers/postgres.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('G13 aggregates: filtered, windowed and max over a reverse link, own company and live children only; a rule reads the total as the write leaves its window, under a grant in the order company; a visit write waits on its order', { timeout: 1_500_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('filtered-aggregates', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        // Installing runs release verification on the declaring release.
        const compiledApplication = (0, filtered_aggregates_fixture_js_1.workOrderApplication)((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ rule: true }));
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'filtered-aggregates', {
            compiledApplication,
        }).catch((error) => strict_1.default.fail(`the declaring release failed to install: ${String(error.code)} ${error.message}`));
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const south = (0, node_crypto_1.randomUUID)();
            const southCreated = await world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                    [`${filtered_aggregates_fixture_js_1.NS}:field.legal_entity_code`]: 'SOUTH',
                    [`${filtered_aggregates_fixture_js_1.NS}:field.legal_entity_name`]: 'South',
                    [`${filtered_aggregates_fixture_js_1.NS}:field.legal_entity_status`]: `${filtered_aggregates_fixture_js_1.NS}:option.legal_entity_status_active`,
                    [`${filtered_aggregates_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                },
            });
            strict_1.default.equal(southCreated.outcome, 'succeeded');
            const order = async (company, name) => {
                const created = await world.invoke('custom_work_order_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId: company,
                    values: {
                        [(0, filtered_aggregates_fixture_js_1.o)('name')]: name,
                        [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-10',
                        [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '100',
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                return created.readBack;
            };
            const visit = (company, parent, status, hours, date) => world.invoke('custom_visit_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [(0, filtered_aggregates_fixture_js_1.v)('status')]: status,
                    [(0, filtered_aggregates_fixture_js_1.v)('hours')]: hours,
                    [(0, filtered_aggregates_fixture_js_1.v)('visit_date')]: date,
                },
                relations: { [filtered_aggregates_fixture_js_1.LINK]: parent },
            });
            const created = async (...args) => {
                const result = await visit(...args);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const get = (recordId, company) => world.runtime.entry.run(manager, (view) => world.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_2.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${filtered_aggregates_fixture_js_1.NS}:query.custom_work_order_get`,
                arguments: {
                    recordId,
                    [`${filtered_aggregates_fixture_js_1.NS}:parameter.custom_work_order_get_legal_entity_scope`]: company,
                },
            }));
            const totals = async (recordId, company = agent_world_js_1.COMPANY) => {
                const result = await get(recordId, company);
                strict_1.default.equal(result.records.length, 1, JSON.stringify(result));
                const values = result.records[0].values;
                return [filtered_aggregates_fixture_js_1.OPEN_VISITS, filtered_aggregates_fixture_js_1.RECENT_HOURS, filtered_aggregates_fixture_js_1.LONGEST_VISIT].map((id) => (0, line_totals_suite_js_1.canonical)(values[id]));
            };
            const north = await order(agent_world_js_1.COMPANY, 'North job');
            const neighbour = await order(agent_world_js_1.COMPANY, 'North other job');
            const southern = await order(south, 'South job');
            // An empty order: a count and a sum are zero, a max is absent.
            strict_1.default.deepEqual(await totals(north.recordId), ['0', '0', null]);
            // From-edge (start - 7 days, included), inside and done, to-edge
            // (start itself, not included), before the window, and archived.
            await created(agent_world_js_1.COMPANY, north.recordId, 'Open', '2', '2026-03-03');
            await created(agent_world_js_1.COMPANY, north.recordId, 'Done', '3', '2026-03-09');
            const edge = await created(agent_world_js_1.COMPANY, north.recordId, 'Open', '5', '2026-03-10');
            await created(agent_world_js_1.COMPANY, north.recordId, 'Open', '7', '2026-03-02');
            const archived = await created(agent_world_js_1.COMPANY, north.recordId, 'Open', '11', '2026-03-05');
            const archive = await world.invoke('custom_visit_archive', {
                recordId: archived.recordId,
                expectedRevision: archived.revision,
            });
            strict_1.default.equal(archive.outcome, 'succeeded', JSON.stringify(archive));
            // Another order's visit in the same company, and South's own.
            await created(agent_world_js_1.COMPANY, neighbour.recordId, 'Open', '13', '2026-03-05');
            await created(south, southern.recordId, 'Open', '17', '2026-03-05');
            // A South visit cannot point at North's order at all.
            strict_1.default.doesNotMatch(await (0, line_totals_suite_js_1.outcome)(visit(south, north.recordId, 'Open', '19', '2026-03-05')), /"outcome":"succeeded"/u, "a South visit linked to North's order");
            const [open, recent, longest] = await totals(north.recordId);
            // Asserted max first: only a counted archived, foreign-order or
            // foreign-company visit moves it (11, 13 or 17 hours).
            strict_1.default.equal(longest, '7', "an archived visit, another order's or another company's visit was counted");
            strict_1.default.equal(recent, '5', 'the window ends were not inclusive and exclusive as declared');
            strict_1.default.equal(open, '3', 'the filter was not applied to the count');
            // South's own visit is inside South's window too.
            strict_1.default.deepEqual(await totals(southern.recordId, south), [
                '1',
                '17',
                '17',
            ]);
            // The rule: the hour limit covers the recent hours (5).
            const update = (record, patch) => world.invoke('custom_work_order_update', {
                recordId: record.recordId,
                expectedRevision: record.revision,
                patch,
            });
            let current = north;
            const refused = await (0, line_totals_suite_js_1.outcome)(update(current, { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '4' }));
            strict_1.default.match(refused, /MODULE_VALIDATION_REFUSED/u, 'a limit below the recent hours was accepted');
            const covered = await update(current, { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '5' });
            strict_1.default.equal(covered.outcome, 'succeeded', JSON.stringify(covered));
            current = covered.readBack;
            // Moving the start moves the window the rule reads: from 03-04 the
            // window is 02-25..03-03, holding the 7 h and 2 h visits (9 h).
            strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(update(current, {
                [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-04',
                [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '8',
            })), /MODULE_VALIDATION_REFUSED/u, 'the rule read the window as stored, not as the write leaves it');
            // B1 (after the check above, so each mutation reds on its own
            // assertion): moving only the window's end (the start, to 03-04: 9 h in
            // the window) runs the rule, though the limit is unchanged.
            strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(update(current, { [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-04' })), /MODULE_VALIDATION_REFUSED/u, "moving the window's end alone did not run the rule");
            const moved = await update(current, {
                [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-04',
                [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '9',
            });
            strict_1.default.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
            current = moved.readBack;
            // A visit write waits on its order's lock (a rule reading the
            // total and a visit change are serialized). The holder's NO KEY
            // UPDATE does not block the foreign key's KEY SHARE, only the
            // aggregate's parent lock.
            const table = await (0, line_totals_suite_js_1.tableHolding)(pool, north.recordId);
            const holder = await pool.connect();
            let settled;
            try {
                await holder.query('BEGIN');
                await holder.query(`SELECT 1 FROM north_star_module.${(0, pg_1.escapeIdentifier)(table)} WHERE record_id = $1 FOR NO KEY UPDATE`, [north.recordId]);
                const changing = (0, line_totals_suite_js_1.outcome)(world.invoke('custom_visit_update', {
                    recordId: edge.recordId,
                    expectedRevision: edge.revision,
                    patch: { [(0, filtered_aggregates_fixture_js_1.v)('status')]: 'Done' },
                }));
                await (0, line_totals_suite_js_1.lockWaiters)(pool, 1).catch(() => strict_1.default.fail('a visit change did not wait on its order lock'));
                await holder.query('COMMIT');
                settled = await changing;
            }
            finally {
                await holder.query('ROLLBACK').catch(() => undefined);
                holder.release();
            }
            strict_1.default.match(settled, /"outcome":"succeeded"/u, settled);
            strict_1.default.equal((await totals(north.recordId))[0], '2');
            // BATCH-260: a duplicate visit merged into the one that stays leaves
            // the totals of its order, and the merge waits on that order's lock.
            const twice = await order(agent_world_js_1.COMPANY, 'Entered twice');
            const kept = await created(agent_world_js_1.COMPANY, twice.recordId, 'Open', '4', '2026-03-05');
            const duplicate = await created(agent_world_js_1.COMPANY, twice.recordId, 'Open', '6', '2026-03-05');
            strict_1.default.deepEqual(await totals(twice.recordId), ['2', '10', '6']);
            const pair = {
                entityId: filtered_aggregates_fixture_js_1.VISIT,
                duplicateId: duplicate.recordId,
                keepId: kept.recordId,
            };
            const { recordMerges } = world.runtime;
            const shown = await world.runtime.entry.run(manager, (view) => recordMerges.preview(view, pair));
            strict_1.default.ok(shown.kind === 'preview' && shown.confirmation, JSON.stringify(shown));
            const { confirmation } = shown;
            const reader = await pool.connect();
            let merged;
            try {
                await reader.query('BEGIN');
                await reader.query(`SELECT 1 FROM north_star_module.${(0, pg_1.escapeIdentifier)(await (0, line_totals_suite_js_1.tableHolding)(pool, twice.recordId))} WHERE record_id = $1 FOR NO KEY UPDATE`, [twice.recordId]);
                const merging = world.runtime.entry.run(manager, (view) => recordMerges.confirm(view, {
                    ...pair,
                    ...confirmation,
                    requestKey: (0, node_crypto_1.randomUUID)(),
                }));
                await (0, line_totals_suite_js_1.lockWaiters)(pool, 1).catch(() => strict_1.default.fail('a merge did not wait on the lock of its order'));
                strict_1.default.deepEqual(await totals(twice.recordId), ['2', '10', '6']);
                await reader.query('COMMIT');
                merged = await merging;
            }
            finally {
                await reader.query('ROLLBACK').catch(() => undefined);
                reader.release();
            }
            strict_1.default.equal(merged.kind, 'merged', JSON.stringify(merged));
            strict_1.default.deepEqual(await totals(twice.recordId), ['1', '4', '4'], 'a merged duplicate still stands in the totals of its order');
            // Grant in the order's company: the visits' read granted only in
            // South leaves North's total unreadable to the rule and withheld
            // on the page; granted in North, the rule decides again.
            const { tenantId, environmentId } = world.runtime.identity;
            const { permissionId, principalId } = await world.runtime.entry.run(manager, (view) => Promise.resolve({
                permissionId: (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, filtered_aggregates_fixture_js_1.VISIT_LIST).permissionId,
                principalId: (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId,
            }));
            const role = (0, node_crypto_1.randomUUID)();
            await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
             VALUES ($1, $2, $3, 'g13-visit-reader')`, [tenantId, environmentId, role]);
            // Every existing grant of the visits' read is revoked; one role
            // holds it again, joined below in one company at a time.
            const revoked = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                AND revoked_at IS NULL
            RETURNING resource_id`, [tenantId, environmentId, permissionId]);
            strict_1.default.ok(revoked.rowCount);
            await pool.query(`INSERT INTO platform.current_policy_permission_grants
               (tenant_id, environment_id, role_id, permission_id, resource_id)
             VALUES ($1, $2, $3, $4, $5)`, [
                tenantId,
                environmentId,
                role,
                permissionId,
                revoked.rows[0].resource_id,
            ]);
            const membership = (0, node_crypto_1.randomUUID)();
            await pool.query(`INSERT INTO platform.current_policy_memberships
               (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, $3, $4, $5, $6)`, [tenantId, environmentId, membership, principalId, role, south]);
            strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(update(current, { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '1' })), /MODULE_VALIDATION_OPERAND_UNREADABLE/u, "a grant in another company read the order's total");
            const page = await get(north.recordId, agent_world_js_1.COMPANY);
            strict_1.default.ok(!Object.hasOwn(page.records[0].values, filtered_aggregates_fixture_js_1.RECENT_HOURS) &&
                page.records[0].withheldFieldIds?.includes(filtered_aggregates_fixture_js_1.RECENT_HOURS), `a total over visits the reader cannot read was shown: ${JSON.stringify(page.records[0])}`);
            await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
              WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`, [tenantId, environmentId, membership, agent_world_js_1.COMPANY]);
            strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(update(current, { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '1' })), /MODULE_VALIDATION_REFUSED/u, "a grant in the order's own company did not let the rule decide");
            // B3: the visits' read granted in North, but North's company read
            // scope denied: the rule cannot read the visits a get could not
            // show, so a limit that covers them (10 >= 9) is still refused as
            // unreadable; with the scope granted again it is accepted.
            const scopeGrants = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                AND revoked_at IS NULL
            RETURNING role_id`, [tenantId, environmentId, request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID]);
            strict_1.default.ok(scopeGrants.rowCount);
            strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(update(current, { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '10' })), /MODULE_VALIDATION_OPERAND_UNREADABLE/u, "a rule read visits outside the writer's company read scope");
            // The grant key is (role, permission): the revoked rows return.
            await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
              WHERE tenant_id = $1 AND environment_id = $2 AND permission_id = $3
                AND role_id = ANY($4::uuid[])`, [
                tenantId,
                environmentId,
                request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID,
                scopeGrants.rows.map((grant) => grant.role_id),
            ]);
            const scoped = await update(current, { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '10' });
            strict_1.default.equal(scoped.outcome, 'succeeded', JSON.stringify(scoped));
            // Fix round 2, B3 narrowing (the check's scenario): the writer
            // holds North's read scope and the visits' list; the read ingress's
            // query policy narrowing hides a 5-hour visit. Unnarrowed, 5 h are
            // in the window, so a limit of 4 is refused and 6 would pass.
            const hidden = await order(agent_world_js_1.COMPANY, 'Narrowed job');
            await created(agent_world_js_1.COMPANY, hidden.recordId, 'Hidden', '5', '2026-03-05');
            strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(update(hidden, { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '4' })), /MODULE_VALIDATION_REFUSED/u, 'the unnarrowed rule did not read the 5-hour visit');
            const narrowedPool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 2);
            try {
                const context = await (0, composed_application_runtime_js_1.trustedContext)(world.runtime.identity);
                const narrowed = (0, serving_gateways_js_1.composeServingGateways)(narrowedPool, narrowedPool, context, await (0, serving_gateways_js_1.loadServingRelease)(narrowedPool, context, world.runtime.activeReleaseId), new metrics_js_1.ObservabilityMetrics(), {
                    providerErrorMappings: [],
                    writeInvariants: [],
                    localDemoIdentity: true,
                    queryPolicyNarrowing: narrowingHiding((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ rule: true }), 'Hidden'),
                });
                const listed = await world.runtime.entry.run(manager, (view) => narrowed.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_2.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: filtered_aggregates_fixture_js_1.VISIT_LIST,
                    arguments: {
                        includeArchived: false,
                        [`${filtered_aggregates_fixture_js_1.NS}:parameter.custom_visit_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                        list: {
                            cursor: null,
                            matchMode: 'substring',
                            pageSize: 100,
                            relationLabels: [],
                            schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                            search: '',
                            sort: [],
                        },
                    },
                }));
                strict_1.default.ok(listed.records.length > 0, JSON.stringify(listed));
                strict_1.default.ok(listed.records.every((record) => record.values[(0, filtered_aggregates_fixture_js_1.v)('status')] !== 'Hidden'), `the narrowing did not hide the 5-hour visit: ${JSON.stringify(listed.records)}`);
                const page = await world.runtime.entry.run(manager, (view) => narrowed.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_2.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: filtered_aggregates_fixture_js_1.ORDER_GET,
                    arguments: {
                        recordId: hidden.recordId,
                        [`${filtered_aggregates_fixture_js_1.NS}:parameter.custom_work_order_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                    },
                }));
                strict_1.default.ok(page.records[0].withheldFieldIds?.includes(filtered_aggregates_fixture_js_1.RECENT_HOURS), `the narrowed get showed the total: ${JSON.stringify(page.records[0])}`);
                const narrowedUpdate = (limit) => world.runtime.entry.run(manager, (view) => narrowed.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: filtered_aggregates_fixture_js_1.ORDER_UPDATE,
                    input: {
                        recordId: hidden.recordId,
                        expectedRevision: hidden.revision,
                        patch: { [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: limit },
                    },
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: null,
                }, narrowed.operationMediation.issueInvocation(view, 'UI')));
                // A limit that covers the visible hours but not the hidden visit,
                // and one that covers both: neither may decide on a narrowed read.
                strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(narrowedUpdate('6')), /MODULE_VALIDATION_OPERAND_UNREADABLE/u, "the rule decided on a total the get withholds under the read ingress's narrowing");
                strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(narrowedUpdate('4')), /MODULE_VALIDATION_OPERAND_UNREADABLE/u, 'a narrowed rule read refused as a decision, not as unreadable');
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
                const workerPool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_workflow_worker', 2);
                const customization = await (0, composition_root_js_1.openCustomizeService)({
                    databaseUrl,
                    tenantSlug: 'filtered-aggregates',
                    compiledApplication: compiledApplication,
                });
                try {
                    const service = customization.service;
                    const activate = async (patch, reviewed) => {
                        const draft = await service.draft(patch, reviewed ? 'conversationalAi' : 'declarativeEditor');
                        strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                        const approval = await service.approve(draft.patchId, ...(reviewed ? [draft.workflowReviewDigest] : []));
                        await service.activate(draft.patchId);
                        return approval;
                    };
                    // The activation approver, whose grants a run intersects with.
                    const approval = await activate({
                        kind: 'addField',
                        entity: filtered_aggregates_fixture_js_1.VISIT,
                        field: { label: 'Note', type: 'text' },
                    }, false);
                    const approver = (await pool.query(`SELECT approving_human_id FROM platform.release_approvals
                    WHERE tenant_id = $1 AND environment_id = $2 AND activation_attempt_id = $3`, [tenantId, environmentId, approval.activationAttemptId])).rows[0].approving_human_id;
                    const operator = await (0, composed_application_runtime_js_1.trustedContext)({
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
                        action: action,
                        permissionId: `${filtered_aggregates_fixture_js_1.NS}:permission.${type}_${action}`,
                        resourceId: `${filtered_aggregates_fixture_js_1.NS}:entity.${type}`,
                    }));
                    await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, {
                        tenantId,
                        environmentId,
                        principalId: (0, workflow_admission_js_1.workflowAutomationPrincipal)(tenantId, environmentId, workflowId),
                    }, bindings, `g13-workflow-${workflowId}`);
                    await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, operator, bindings, 'g13-workflow-approver');
                    const trigger = schemas_js_1.RecordCreatedTriggerSchema.parse({
                        kind: 'recordCreated',
                        triggerVersion: 'v1',
                        recordTypeId: filtered_aggregates_fixture_js_1.VISIT,
                    });
                    const grants = { queries: [], operations: [filtered_aggregates_fixture_js_1.ORDER_CREATE] };
                    const view = await new workflow_gateway_js_1.PostgresWorkflowGateway(narrowedPool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS).loadView(operator);
                    const fixtureEvent = {
                        type: 'recordCreated',
                        eventId: (0, node_crypto_1.randomUUID)(),
                        recordTypeId: filtered_aggregates_fixture_js_1.VISIT,
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                    };
                    const values = {
                        [(0, filtered_aggregates_fixture_js_1.o)('name')]: 'Unattended job',
                        [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-10',
                        [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '0',
                    };
                    const body = `sdk.operation(${JSON.stringify(filtered_aggregates_fixture_js_1.ORDER_CREATE)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: ${JSON.stringify(values)} });`;
                    const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(narrowedPool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
                        body,
                        executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants, undefined, undefined, trigger)).executable,
                        authoredBy: operator.principalId,
                        fixtures: [
                            {
                                event: fixtureEvent,
                                effects: [
                                    {
                                        call: {
                                            kind: 'operation',
                                            id: filtered_aggregates_fixture_js_1.ORDER_CREATE,
                                            input: {
                                                recordId: fixtureEvent.eventId,
                                                legalEntityId: agent_world_js_1.COMPANY,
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
                            },
                        ],
                    }));
                    await activate({
                        kind: 'saveWorkflow',
                        workflow: {
                            schemaVersion: 'v6',
                            workflowId,
                            trigger,
                            bodyDigest,
                            grants,
                        },
                    }, true);
                    // One visit (one run) per worker.
                    const triggering = await order(agent_world_js_1.COMPANY, 'Triggering job');
                    const visits = {
                        unstated: await created(agent_world_js_1.COMPANY, triggering.recordId, 'Open', '1', '2026-03-20'),
                        narrowed: await created(agent_world_js_1.COMPANY, triggering.recordId, 'Open', '1', '2026-03-20'),
                        none: await created(agent_world_js_1.COMPANY, triggering.recordId, 'Open', '1', '2026-03-20'),
                    };
                    await new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool).claim(scope);
                    const settle = async (visitId, narrowing) => {
                        const runId = (await pool.query(`SELECT r.run_id FROM platform.workflow_runs AS r
                       JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
                      WHERE i.tenant_id = $1 AND i.workflow_id = $2 AND i.trigger_record_id = $3`, [tenantId, workflowId, visitId])).rows[0]?.run_id;
                        strict_1.default.ok(runId, 'the visit started no workflow run');
                        const execution = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, narrowedPool, new workflow_gateway_js_1.PostgresWorkflowGateway(narrowedPool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS, narrowing));
                        let row = { status: 'RUNNABLE', reason: null };
                        for (let step = 0; step < 4 && row.status === 'RUNNABLE'; step += 1) {
                            await execution.step(scope, runId);
                            row = (await pool.query('SELECT status, reason FROM platform.workflow_runs WHERE run_id = $1', [runId])).rows[0];
                        }
                        return row.reason === null
                            ? row.status
                            : `${row.status}:${row.reason}`;
                    };
                    strict_1.default.equal(await settle(visits.unstated.recordId, undefined), 'QUARANTINED:MODULE_VALIDATION_OPERAND_UNREADABLE', 'an interpreter never told the narrowing read the total as unnarrowed');
                    strict_1.default.equal(await settle(visits.narrowed.recordId, narrowingHiding((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ rule: true }), 'Hidden')), 'QUARANTINED:MODULE_VALIDATION_OPERAND_UNREADABLE', "a workflow rule decided on a total the read ingress's narrowing withholds");
                    strict_1.default.equal(await settle(visits.none.recordId, null), 'COMPLETED', 'a workflow worker told "none" did not decide the rule');
                }
                finally {
                    await customization.close();
                    await workerPool.end();
                }
                // Fix round 4, narrowing default (G13-check3): the terminal
                // agent's composition is given no narrowing configuration, so it
                // leaves the narrowing unstated and never states "none" beside a
                // server that narrows. Its create with an hour limit of 0 (which
                // would pass on zero recent hours) refuses with exactly
                // UNREADABLE; this fixture deployment, configured "none", decides.
                const unattended = (recordId) => ({
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: filtered_aggregates_fixture_js_1.ORDER_CREATE,
                    input: {
                        recordId,
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [(0, filtered_aggregates_fixture_js_1.o)('name')]: 'Terminal job',
                            [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-10',
                            [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '0',
                        },
                    },
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: null,
                });
                const terminal = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                    compiledApplication: compiledApplication,
                    databaseUrl,
                    tenantSlug: 'filtered-aggregates',
                });
                try {
                    const refused = await terminal.entry
                        .run(manager, (view) => terminal.operationGateway.invoke(view, unattended((0, node_crypto_1.randomUUID)()), terminal.operationMediation.issueInvocation(view, 'AGENT')))
                        .then((result) => JSON.stringify(result), (error) => String(error.code));
                    strict_1.default.equal(refused, 'MODULE_VALIDATION_OPERAND_UNREADABLE', 'a composition given no narrowing configuration stated "none"');
                }
                finally {
                    await terminal.close();
                }
                const configured = await world.runtime.entry.run(manager, (view) => world.runtime.operationGateway.invoke(view, unattended((0, node_crypto_1.randomUUID)()), world.runtime.operationMediation.issueInvocation(view, 'AGENT')));
                strict_1.default.equal(configured.outcome, 'succeeded', JSON.stringify(configured));
            }
            finally {
                await narrowedPool.end();
            }
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
/**
 * Fix round 2 (B3): a read-ingress query policy narrowing that hides the
 * visits with one status and narrows nothing else (every other query keeps
 * all its rows).
 */
function narrowingHiding(authored, status) {
    const revision = (0, index_js_2.normalizeApplicationPackage)({
        ...authored,
        package: { ...authored.package, provenance: 'firstParty' },
    });
    const contribution = (entityId, filter, columns) => ({
        filter,
        filterPlan: (0, predicate_lowering_js_1.lowerQueryPredicate)(filter, entityId, revision, {
            entities: [
                {
                    entityId,
                    columns: columns.map((fieldId) => ({
                        canonicalFieldId: fieldId,
                        physicalName: (0, storage_js_1.physicalNameFor)('column', fieldId),
                    })),
                    indexes: [],
                },
            ],
        }),
    });
    const node = { schemaVersion: 'v6' };
    return {
        async narrow({ definition }) {
            return definition.queryId === filtered_aggregates_fixture_js_1.VISIT_LIST
                ? contribution(filtered_aggregates_fixture_js_1.VISIT, {
                    ...node,
                    kind: 'fieldComparisonPredicate',
                    field: {
                        ...node,
                        kind: 'fieldReference',
                        targetId: (0, filtered_aggregates_fixture_js_1.v)('status'),
                    },
                    operator: 'notEquals',
                    value: { ...node, kind: 'textValue', value: status },
                }, [(0, filtered_aggregates_fixture_js_1.v)('status')])
                : contribution(definition.sourceEntityId, { ...node, kind: 'booleanPredicate', value: true }, []);
        },
    };
}
/** Fix round 2 (B5): a count of the visits whose units are present. */
const COUNTED_UNITS = (0, filtered_aggregates_fixture_js_1.o)('counted_units');
function unitsAuthored() {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)({
        units: true,
        patches: [
            {
                kind: 'addField',
                entity: filtered_aggregates_fixture_js_1.ORDER,
                field: { label: 'Visit allowance', type: 'number' },
            },
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: filtered_aggregates_fixture_js_1.ORDER,
                value: {
                    kind: 'total',
                    label: 'Counted units',
                    relationId: filtered_aggregates_fixture_js_1.LINK,
                    operator: 'count',
                    where: [{ fieldId: (0, filtered_aggregates_fixture_js_1.v)('units'), operator: 'present' }],
                },
            },
        ],
    });
    const node = { schemaVersion: 'v6' };
    const field = (fieldId) => ({
        ...node,
        kind: 'field',
        fieldId,
        select: 'value',
    });
    authored.formulaRules = [
        ...(authored.formulaRules ?? []),
        {
            kind: 'validationRule',
            ...node,
            ruleId: `${filtered_aggregates_fixture_js_1.NS}:rule.custom_work_order_allowance_covers_units`,
            targetId: filtered_aggregates_fixture_js_1.ORDER,
            boundOperationIds: [filtered_aggregates_fixture_js_1.ORDER_CREATE, filtered_aggregates_fixture_js_1.ORDER_UPDATE],
            trigger: { kind: 'afterDefaultsOrChangedFields', ...node },
            absence: { kind: 'validationThreeValued', ...node },
            effect: 'refuse',
            existingRecords: 'grandfather',
            message: 'The visit allowance is below the visits with units.',
            fieldAnchors: [(0, filtered_aggregates_fixture_js_1.o)('visit_allowance')],
            predicate: {
                ...node,
                kind: 'comparison',
                operator: 'greaterThanOrEqual',
                left: field((0, filtered_aggregates_fixture_js_1.o)('visit_allowance')),
                right: field(COUNTED_UNITS),
            },
        },
    ];
    return authored;
}
(0, node_test_1.default)('G13 fix round 2 B5: a stored whole number outside the evaluator bound is never counted, even by a present-only filter; the rule refuses as malformed and the get refuses the total', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('filtered-aggregates-bound', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'filtered-aggregates-bound', { compiledApplication: (0, filtered_aggregates_fixture_js_1.workOrderApplication)(unitsAuthored()) });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const created = await world.invoke('custom_work_order_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, filtered_aggregates_fixture_js_1.o)('name')]: 'Bounded job',
                    [(0, filtered_aggregates_fixture_js_1.o)('start')]: '2026-03-10',
                    [(0, filtered_aggregates_fixture_js_1.o)('hour_limit')]: '100',
                    [(0, filtered_aggregates_fixture_js_1.o)('visit_allowance')]: '5',
                },
            });
            strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
            const job = created.readBack;
            const visited = await world.invoke('custom_visit_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [(0, filtered_aggregates_fixture_js_1.v)('status')]: 'Open',
                    [(0, filtered_aggregates_fixture_js_1.v)('hours')]: '1',
                    [(0, filtered_aggregates_fixture_js_1.v)('visit_date')]: '2026-03-05',
                    [(0, filtered_aggregates_fixture_js_1.v)('units')]: '7',
                },
                relations: { [filtered_aggregates_fixture_js_1.LINK]: job.recordId },
            });
            strict_1.default.equal(visited.outcome, 'succeeded', JSON.stringify(visited));
            const update = (allowance) => world.invoke('custom_work_order_update', {
                recordId: job.recordId,
                expectedRevision: job.revision,
                patch: { [(0, filtered_aggregates_fixture_js_1.o)('visit_allowance')]: allowance },
            });
            // The rule reads the count: one visit with units is over 0.
            strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(update('0')), /MODULE_VALIDATION_REFUSED/u, 'the rule did not read the count of visits with units');
            // The visit's units become a 41-digit whole number, outside the
            // evaluator's 40-character bound.
            await pool.query(`UPDATE north_star_module.${(0, pg_1.escapeIdentifier)((0, storage_js_1.physicalNameFor)('table', filtered_aggregates_fixture_js_1.VISIT))}
                SET ${(0, pg_1.escapeIdentifier)((0, storage_js_1.physicalNameFor)('column', (0, filtered_aggregates_fixture_js_1.v)('units')))} = $2::numeric
              WHERE record_id = $1`, [visited.readBack.recordId, `1${'0'.repeat(40)}`]);
            strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(update('1')), /MODULE_VALIDATION_OPERAND_MALFORMED/u, 'a present-only filter counted a stored whole number outside the evaluator bound');
            await strict_1.default.rejects(world.runtime.entry.run(manager, (view) => world.runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_2.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: filtered_aggregates_fixture_js_1.ORDER_GET,
                arguments: {
                    recordId: job.recordId,
                    [`${filtered_aggregates_fixture_js_1.NS}:parameter.custom_work_order_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                },
            })), (error) => error.code === 'MODULE_ROLLUP_VALUE_MALFORMED', 'the get counted a stored whole number outside the evaluator bound');
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('G13 fix round B2: a templated create whose member and entered lines exceed its allowed lines is refused before commit; within them it commits and counts both', { timeout: 900_000 }, async () => {
    await (0, line_totals_suite_js_1.withRental)('filtered-aggregates-template', { template: true, maximumLines: 200, lineCount: true }, async (world, _pool, install) => {
        // The binding is activated through the Customize service, whose
        // admission has the verifier connection template verification needs.
        const opened = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl: install.databaseUrl,
            tenantSlug: 'filtered-aggregates-template',
            compiledApplication: install.compiledApplication,
        });
        try {
            const offers = (await opened.service.targets()).templateBindings;
            const offer = offers.find((entry) => entry.frame.formId === line_totals_fixture_js_1.TEMPLATE_FORM);
            strict_1.default.ok(offer, 'the rental form offers no template binding');
            const drafted = await opened.service.draft((0, record_template_binding_js_1.draftTemplateBinding)(offers, {
                formId: line_totals_fixture_js_1.TEMPLATE_FORM,
                contextId: null,
                required: false,
                lifecycle: 'active',
                fields: offer.columns.map((column) => ({
                    fieldId: column.fieldId,
                    copyEligible: true,
                })),
            }), 'visualBuilder');
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
        }
        finally {
            await opened.close();
        }
        const library = world.runtime.recordTemplates;
        const run = (work) => world.runtime.entry.run(manager, work);
        const target = { company: agent_world_js_1.COMPANY, form: line_totals_fixture_js_1.TEMPLATE_FORM };
        const review = await run((view) => library.review(view, target, null, 0, {
            version: 1,
            label: 'Standard hire',
            columns: [{ fieldId: (0, line_totals_fixture_js_1.l)('item'), caption: 'Item' }],
            members: [
                {
                    key: 'delivery',
                    kind: 'row',
                    caption: 'Delivery',
                    cells: { [(0, line_totals_fixture_js_1.l)('item')]: 'Delivery' },
                },
            ],
        }));
        const published = await run((view) => library.publish(view, review.reviewId, review.digest));
        await run((view) => library.assign(view, target, 'wholeType', 0, published.revisionId));
        // One template member and one entered line: two lines.
        const create = async (allowed) => {
            const input = {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                relations: {},
                values: {
                    [(0, line_totals_fixture_js_1.h)('name')]: `Templated hire ${allowed}`,
                    [(0, line_totals_fixture_js_1.h)('currency')]: 'USD',
                    [line_totals_fixture_js_1.ALLOWED_LINES]: allowed,
                },
                templateLines: [
                    {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        values: {
                            [(0, line_totals_fixture_js_1.l)('item')]: 'Excavator',
                            [(0, line_totals_fixture_js_1.l)('days')]: '2',
                            [(0, line_totals_fixture_js_1.l)('daily_rate')]: '15',
                        },
                    },
                ],
            };
            const key = (0, node_crypto_1.randomUUID)();
            await run((view) => library.prepareCreate(view, line_totals_fixture_js_1.TEMPLATE_FORM, key, input));
            return {
                input,
                result: world.invoke('custom_rental_contract_create', input, {
                    idempotencyKey: key,
                }),
            };
        };
        const over = await create('1');
        strict_1.default.match(await (0, line_totals_suite_js_1.outcome)(over.result), /^MODULE_VALIDATION_REFUSED /u, 'a create with two lines committed under one allowed line');
        const within = await create('2');
        const committed = await within.result;
        strict_1.default.equal(committed.outcome, 'succeeded', JSON.stringify(committed));
        const page = await (0, line_totals_suite_js_1.arrange)(world).header(within.input.recordId);
        strict_1.default.equal((0, line_totals_suite_js_1.canonical)(page.values[line_totals_fixture_js_1.LINE_COUNT]), '2', JSON.stringify(page));
    });
});
(0, node_test_1.default)('G13 fix round B6: a count of inventory movements (which the posting writer inserts itself) never reaches an install: the release refuses to compile', () => {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    authored.rollups.push({
        schemaVersion: 'v6',
        fieldId: `${filtered_aggregates_fixture_js_1.NS}:field.inventory_transaction_line_movement_count`,
        entityId: `${filtered_aggregates_fixture_js_1.NS}:entity.inventory_transaction_line`,
        label: 'Movements',
        relationId: `${filtered_aggregates_fixture_js_1.NS}:relation.inventory_movement_transaction_line`,
        operator: 'count',
        maximumLines: 1,
        materialize: 'onRead',
    });
    const compiled = (0, filtered_aggregates_fixture_js_1.compileWorkOrders)(authored);
    strict_1.default.ok(compiled.status === 'failed', 'a movement count compiled');
    strict_1.default.match(JSON.stringify(compiled.diagnostics), /records the server writes itself/u);
});
(0, node_test_1.default)('G13 fix round 2 B6: the six Inventory capability operations moved to Sales (same capability and write targets) still leave a movement count refused at compile', () => {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    const moved = authored.operations.filter((operation) => operation.effect?.kind === 'registeredCapabilityEffect' &&
        operation.module.targetId === `${filtered_aggregates_fixture_js_1.NS}:module.inventory`);
    strict_1.default.equal(moved.length, 6, 'the Inventory module declares six capability operations');
    for (const operation of moved)
        operation.module = { ...operation.module, targetId: `${filtered_aggregates_fixture_js_1.NS}:module.sales` };
    authored.rollups.push({
        schemaVersion: 'v6',
        fieldId: `${filtered_aggregates_fixture_js_1.NS}:field.inventory_transaction_line_movement_count`,
        entityId: `${filtered_aggregates_fixture_js_1.NS}:entity.inventory_transaction_line`,
        label: 'Movements',
        relationId: `${filtered_aggregates_fixture_js_1.NS}:relation.inventory_movement_transaction_line`,
        operator: 'count',
        maximumLines: 1,
        materialize: 'onRead',
    });
    const compiled = (0, filtered_aggregates_fixture_js_1.compileWorkOrders)(authored);
    strict_1.default.ok(compiled.status === 'failed', 'moving the capability operations to another module let a movement count compile');
    strict_1.default.match(JSON.stringify(compiled.diagnostics), /records the server writes itself/u);
});
(0, node_test_1.default)('G13 fix round 3 B6: receipts moved to Catalog still reference a server-written order line, so a receipt count on the order line is refused at compile', () => {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    const receiptEntities = new Set(['goods_receipt', 'goods_receipt_line'].map((name) => `${filtered_aggregates_fixture_js_1.NS}:entity.${name}`));
    const moved = authored.entities.filter((entity) => receiptEntities.has(entity.entityId));
    strict_1.default.equal(moved.length, receiptEntities.size);
    // The owned lines and their receipt share a module. The capability writers
    // stay in Purchasing, and receipt lines still reference the order line.
    const catalog = { ...moved[0].module, targetId: `${filtered_aggregates_fixture_js_1.NS}:module.catalog` };
    for (const [index, entity] of moved.entries())
        Object.assign(entity, { module: catalog, orderKey: 70 + index * 10 });
    for (const query of authored.queries)
        if (receiptEntities.has(query.sourceEntity.targetId))
            query.module = catalog;
    for (const operation of authored.operations)
        if (receiptEntities.has(operation.effect?.entity?.targetId ?? ''))
            operation.module = catalog;
    for (const surface of authored.surfaces)
        if (surface.surfaceId.startsWith(`${filtered_aggregates_fixture_js_1.NS}:surface.goods_receipt_`))
            surface.module = catalog;
    const baseline = (0, filtered_aggregates_fixture_js_1.compileWorkOrders)(authored);
    strict_1.default.equal(baseline.status, 'compiled', JSON.stringify(baseline.diagnostics));
    authored.rollups.push({
        schemaVersion: 'v6',
        fieldId: `${filtered_aggregates_fixture_js_1.NS}:field.purchase_order_line_receipt_count`,
        entityId: `${filtered_aggregates_fixture_js_1.NS}:entity.purchase_order_line`,
        label: 'Receipts',
        relationId: `${filtered_aggregates_fixture_js_1.NS}:relation.goods_receipt_line_order_line`,
        operator: 'count',
        maximumLines: 1,
        materialize: 'onRead',
    });
    const compiled = (0, filtered_aggregates_fixture_js_1.compileWorkOrders)(authored);
    strict_1.default.ok(compiled.status === 'failed', 'a receipt count over a reference into a server-written order line compiled');
    strict_1.default.match(JSON.stringify(compiled.diagnostics), /records the server writes itself/u);
});
