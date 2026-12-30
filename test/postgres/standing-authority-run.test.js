"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-283 (estimate 106 s)
/**
 * SCHED-3A end to end: a leased occurrence acts through the application's own
 * gateways on the seeded release. The robot has no rights; what it may do is its
 * holder's live rights cut to the signed list and the company. No real kind of
 * work exists: the test leases the test-only kind and drives the gateways itself.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const schedules_js_1 = require("../../packages/postgres-provider/src/schedules.js");
const standing_authority_js_1 = require("../../packages/postgres-provider/src/standing-authority.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const schedule_work_js_1 = require("../../packages/runtime/src/schedule-work.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const schedule_test_kind_js_1 = require("../helpers/schedule-test-kind.js");
const standing_authority_js_2 = require("../helpers/standing-authority.js");
const ROLE = 'local-demo-full-release';
const CREATE = (0, arrange_js_1.op)('purchase_order_create');
(0, node_test_1.default)('a leased occurrence acts through the gateways for its holder, within its list, and never past a step that needs a person', async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('standing-authority-run', async (worlds) => {
        const world = await worlds.fresh('standing-authority-run');
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const { host, port } = new URL(world.databaseUrl);
        const connection = {
            host: host.split(':')[0],
            port: Number(port),
            database: world.databaseName,
        };
        const runtime = new pg_1.default.Pool({ ...connection, user: 'north_star_runtime' });
        const worker = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_workflow_worker',
        });
        const { tenantId, environmentId } = world.runtime.identity;
        const scope = { tenantId, environmentId };
        const desk = (0, standing_authority_js_2.decisionDesk)(connection, scope);
        try {
            const ann = await (0, standing_authority_js_2.signedIn)(admin, scope);
            await (0, standing_authority_js_2.giveRole)(admin, scope, ann.principalId, ROLE, agent_world_js_1.COMPANY);
            const grants = (await admin.query(`SELECT permission_id AS permission, resource_id AS resource FROM platform.current_policy_permission_grants g
             JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
            WHERE (r.tenant_id,r.environment_id,r.role_key)=($1,$2,$3) AND g.revoked_at IS NULL`, [tenantId, environmentId, ROLE])).rows;
            const catalog = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload));
            const entry = (operationId) => {
                const { permissionId } = catalog.find((o) => o.operationId === operationId);
                return {
                    operation: operationId,
                    permission: permissionId,
                    resource: grants.find((g) => g.permission === permissionId).resource,
                };
            };
            const reads = grants
                .filter((g) => g.permission.startsWith('northstar.runtime:permission.semantic') ||
                g.resource === 'northstar.runtime:scope.legal-entity' ||
                /permission\.(?:purchase_order|party|item)_read$/u.test(g.permission))
                .map((g) => ({ operation: null, ...g }));
            // A person must confirm each of these; Ann holds them and lists them.
            const confirmed = catalog.filter((o) => o.lifecycle === 'active' &&
                o.confirmation === 'humanRequired' &&
                grants.some((g) => g.permission === o.permissionId));
            const effectOf = (o) => JSON.stringify(o.effect);
            const engines = ['inventory', 'ledger', 'openitem'].flatMap((engine) => {
                const found = confirmed.find((o) => effectOf(o).includes(`northstar.${engine}:capability.`));
                return found ? [found] : [];
            });
            strict_1.default.ok(engines.length > 0, 'the release has engine steps to refuse');
            const schedules = new schedules_js_1.PostgresSchedules(runtime, (0, schedule_work_js_1.scheduleRecurrenceFrom)(schedule_test_kind_js_1.dailyAtRecurrence, (date) => date.getTime(), (instant) => new Date(instant)), [schedule_test_kind_js_1.TEST_RECORD_KIND]);
            const authorities = new standing_authority_js_1.PostgresStandingAuthorities(runtime);
            const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtime, []);
            const start = async () => {
                const scheduleId = (0, node_crypto_1.randomUUID)();
                await schedules.save(ann.context, {
                    companyId: agent_world_js_1.COMPANY,
                    scheduleId,
                    kind: schedule_test_kind_js_1.TEST_RECORD_KIND,
                    rule: { at: '08:00', start: '2026-01-01' },
                    payload: {},
                    expectedRevision: 0,
                });
                const authority = await authorities.prepare(ann.context, {
                    companyId: agent_world_js_1.COMPANY,
                    scheduleId,
                    scheduleRevision: 1,
                    allowed: [
                        entry(CREATE),
                        ...engines.map((o) => entry(o.operationId)),
                        ...reads,
                    ],
                });
                await desk.sign(ann, agent_world_js_1.COMPANY, authority);
                const occurrence = await (0, standing_authority_js_2.leaseOccurrence)(admin, worker, scope, scheduleId);
                return {
                    authority,
                    entry: (0, standing_authority_js_1.standingRunEntry)(runtime, worker, policy, occurrence),
                };
            };
            const invoke = (view, operationId, input, confirmationGrant = null) => world.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant,
            }, world.runtime.operationMediation.issueInvocation(view, 'SYSTEM'));
            const order = (company = agent_world_js_1.COMPANY) => ({
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: company,
                values: {
                    [(0, arrange_js_1.f)('purchase_order_supplier_party_id')]: (0, arrange_js_1.ids)().cascade,
                    [(0, arrange_js_1.f)('purchase_order_order_date')]: new Date().toISOString(),
                    [(0, arrange_js_1.f)('purchase_order_currency')]: 'CAD',
                },
                relations: {},
            });
            const DENIED = 'SemanticOperationPolicyDeniedError';
            const outcome = (work) => work.then((result) => result.outcome, (error) => error instanceof Error ? error.name : String(error));
            const recorded = async (robot) => (await admin.query(`SELECT i.outcome, i.action_id, i.execution_principal_kind AS kind, i.initiating_human_id AS initiating,
                    i.approving_human_id AS approving, i.delegation_id AS authority, i.delegating_principal_id AS delegator,
                    d.execution_principal_kind AS document
               FROM platform.trust_action_invocations i LEFT JOIN platform.trust_business_change_documents d
                 USING (tenant_id, environment_id, invocation_id)
              WHERE i.execution_principal_id=$1 ORDER BY i.recorded_at`, [robot])).rows;
            await t.test('it creates a record, recorded as AUTOMATION for its holder', async () => {
                const run = await start();
                const input = order();
                const robot = await run.entry.run({}, async (view) => {
                    const result = await invoke(view, CREATE, input);
                    strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                    return view.principalId;
                });
                strict_1.default.deepEqual(await recorded(robot), [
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
                strict_1.default.equal((await world.read('purchase_order', input.recordId)).recordId, input.recordId);
                const { rows } = await admin.query('SELECT 1 FROM platform.current_policy_memberships WHERE principal_id=$1', [robot]);
                strict_1.default.equal(rows.length, 0, 'the robot has no membership of its own');
            });
            await t.test('BATCH-257: a decision inside its own transaction is live, on the connection it holds', async () => {
                const run = await start();
                const read = reads.find(({ permission }) => permission.endsWith('permission.purchase_order_read'));
                const decides = new current_policy_js_1.PostgresCurrentPolicyGateway(runtime, (0, current_policy_js_1.currentPolicyBindingsFromPermissions)([
                    {
                        action: 'read',
                        permissionId: read.permission,
                        resource: { targetId: read.resource },
                    },
                ]));
                // Ending it needs a connection of its own: the run holds the only one.
                const elsewhere = new pg_1.default.Pool({
                    ...connection,
                    user: 'north_star_runtime',
                });
                try {
                    await run.entry.run({}, async (view) => {
                        const context = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
                        const decide = async () => (await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(decides, view, read.permission, {
                            arguments: { legalEntityId: agent_world_js_1.COMPANY },
                            kind: 'registeredSemanticQueryPolicyInput',
                            queryId: 'northstar.app:query.purchase_order_get',
                            requestId: view.requestId,
                            schemaVersion: semantic_query_gateway_js_1.QUERY_POLICY_INPUT_VERSION,
                        })).decision;
                        const answers = await (0, pool_of_one_js_1.onPoolOfOne)('a decision of a scheduled run inside its transaction', () => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, context, (client) => (0, request_context_js_1.readsOnHeldConnection)(runtime, context, client, async () => {
                            const before = await decide();
                            strict_1.default.ok(await new standing_authority_js_1.PostgresStandingAuthorities(elsewhere).end(ann.context, run.authority));
                            return [before, await decide()];
                        })));
                        strict_1.default.deepEqual(answers, ['ALLOW', 'DENY'], 'an ended authority still decided');
                    });
                }
                finally {
                    await elsewhere.end();
                }
            });
            await t.test('an operation Ann holds but did not list, and another company, are refused', async () => {
                const run = await start();
                await run.entry.run({}, async (view) => {
                    const unlisted = (0, arrange_js_1.op)('purchase_order_line_create');
                    strict_1.default.ok(grants.some((g) => g.permission === entry(unlisted).permission));
                    strict_1.default.equal(await outcome(invoke(view, unlisted, {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {},
                        relations: {},
                    })), DENIED);
                    strict_1.default.equal(await outcome(invoke(view, CREATE, order((0, node_crypto_1.randomUUID)()))), DENIED);
                });
            });
            await t.test('no step that needs a person runs: none can be confirmed, and a person’s own token is no use', async () => {
                const run = await start();
                await run.entry.run({}, async (view) => {
                    for (const { operationId } of confirmed)
                        strict_1.default.throws(() => world.runtime.operationMediation.issueConfirmationGrant(view, operationId, { recordId: (0, node_crypto_1.randomUUID)(), expectedRevision: 1 }), { name: 'SemanticOperationConfirmationRequiredError' }, operationId);
                    const input = { recordId: (0, node_crypto_1.randomUUID)(), expectedRevision: 1 };
                    const token = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (person) => {
                        const plain = confirmed.find((o) => {
                            try {
                                world.runtime.operationMediation.issueConfirmationGrant(person, o.operationId, input);
                                return true;
                            }
                            catch {
                                return false;
                            }
                        });
                        return {
                            operationId: plain.operationId,
                            grant: world.runtime.operationMediation.issueConfirmationGrant(person, plain.operationId, input),
                        };
                    });
                    strict_1.default.equal(await outcome(invoke(view, token.operationId, input, token.grant)), 'SemanticOperationConfirmationStaleError');
                    for (const { operationId } of engines)
                        strict_1.default.equal(await outcome(invoke(view, operationId, input)), 'SemanticOperationConfirmationRequiredError', operationId);
                });
            });
            await t.test('a right lost after the request began is refused, never answered from an earlier read', async () => {
                const run = await start();
                const robot = await run.entry.run({}, async (view) => {
                    strict_1.default.equal((await invoke(view, CREATE, order())).outcome, 'succeeded');
                    // The remembered stop is off, so only the live read can refuse.
                    await admin.query('ALTER TABLE platform.current_policy_permission_grants DISABLE TRIGGER standing_suspend_lapsed');
                    await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1', [entry(CREATE).permission]);
                    strict_1.default.equal(await outcome(invoke(view, CREATE, order())), DENIED, 'the same request keeps no right the holder lost');
                    return view.principalId;
                });
                // The refusal itself is on record, attributed the same way.
                const denied = (await recorded(robot)).filter((row) => row.outcome !== 'SUCCEEDED');
                strict_1.default.ok(denied.length > 0, 'the refusal is recorded');
                strict_1.default.ok(denied.every((row) => row.kind === 'AUTOMATION' && row.initiating === ann.principalId));
            });
        }
        finally {
            await desk.close();
            await Promise.all([runtime.end(), worker.end(), admin.end()]);
            await world.close();
        }
    });
});
