"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.nameOf = exports.NOTE = exports.UPDATE = void 0;
exports.withDailyRunWorld = withDailyRunWorld;
/**
 * DAILY-STEP on the seeded release: the schedule's robot lists purchase orders
 * through the application's own query gateway and writes one note on each through its
 * operation gateway. The due reader and the step are test parts.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const daily_items_js_1 = require("../../packages/postgres-provider/src/daily-items.js");
const schedules_js_1 = require("../../packages/postgres-provider/src/schedules.js");
const standing_authority_js_1 = require("../../packages/postgres-provider/src/standing-authority.js");
const daily_work_js_1 = require("../../packages/runtime/src/daily-work.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const schedule_work_js_1 = require("../../packages/runtime/src/schedule-work.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const daily_step_js_1 = require("./daily-step.js");
const standing_authority_js_2 = require("./standing-authority.js");
const ROLE = 'local-demo-full-release';
exports.UPDATE = (0, arrange_js_1.op)('purchase_order_update');
exports.NOTE = 'Looked at by the daily run';
const nameOf = (work) => work.then(() => 'ok', (error) => (error instanceof Error ? error.name : 'error'));
exports.nameOf = nameOf;
async function withDailyRunWorld(label, orderCount, run) {
    return (0, agent_world_js_1.withAgentWorlds)(label, async (worlds) => {
        const opened = await openDailyRunWorld(worlds, label, orderCount);
        try {
            return await run(opened);
        }
        finally {
            await opened.close();
        }
    });
}
async function openDailyRunWorld(worlds, label, orderCount) {
    const world = await worlds.fresh(label);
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
    // Ann holds the working role in this company; Cora holds it everywhere.
    const ann = await (0, standing_authority_js_2.signedIn)(admin, scope);
    await (0, standing_authority_js_2.giveRole)(admin, scope, ann.principalId, ROLE, agent_world_js_1.COMPANY);
    const cora = await (0, standing_authority_js_2.signedIn)(admin, scope);
    await (0, standing_authority_js_2.giveRole)(admin, scope, cora.principalId, ROLE, null);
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
        /permission\.(?:purchase_order|party|item|legal_entity)_read$/u.test(g.permission))
        .map((g) => ({ operation: null, ...g }));
    const orders = [];
    for (let n = 0; n < orderCount; n += 1)
        orders.push((await world.create('purchase_order', {
            supplier_party_id: (0, arrange_js_1.ids)().cascade,
            order_date: new Date().toISOString(),
            currency: 'CAD',
        })).recordId);
    orders.sort();
    const listOrders = async (view, company) => (await world.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: (0, arrange_js_1.q)('purchase_order_list'),
        arguments: {
            includeArchived: false,
            ['northstar.app:parameter.purchase_order_list_legal_entity_scope']: company,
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
    })).records;
    const getItem = (view) => world.runtime.queryGateway.invoke(view, {
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: (0, arrange_js_1.q)('item_get'),
        arguments: { recordId: (0, arrange_js_1.ids)().notebook },
    });
    const probed = {};
    /** What makes an order due; the same cause is never acted on twice. */
    const cause = { text: 'no note yet' };
    /** X: an order whose note is not the run's. Y: write that note. */
    const work = {
        kind: daily_step_js_1.TEST_DAILY_KIND,
        due: {
            async read({ view, companyId, after }) {
                probed.otherCompany = await (0, exports.nameOf)(listOrders(view, (0, node_crypto_1.randomUUID)()));
                const due = (await listOrders(view, companyId))
                    .filter((o) => o.values[(0, arrange_js_1.f)('purchase_order_notes')] !== exports.NOTE)
                    .map(({ recordId }) => ({ recordId, because: cause.text }))
                    .filter(({ recordId }) => after === null || recordId > after)
                    .sort((a, b) => (a.recordId < b.recordId ? -1 : 1));
                return { due, next: null };
            },
        },
        step: {
            operationId: exports.UPDATE,
            async prepare({ view, companyId, recordId }) {
                const order = (await listOrders(view, companyId)).find((o) => o.recordId === recordId);
                return order
                    ? {
                        input: {
                            recordId,
                            expectedRevision: order.revision,
                            patch: { [(0, arrange_js_1.f)('purchase_order_notes')]: exports.NOTE },
                        },
                    }
                    : { nothing: 'The record is no longer there.' };
            },
        },
    };
    const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtime, []);
    const items = {
        ...(0, daily_items_js_1.postgresDailyItemsPort)(runtime, worker, policy),
        scopes: async () => [scope],
    };
    const act = (0, daily_items_js_1.dailyAct)(world.runtime.operationGateway, world.runtime.operationMediation);
    const drain = (does = act, maxItemsPerPass = 1_000) => (0, daily_work_js_1.drainDailyItems)(items, {
        works: [work],
        act: does,
        words: daily_items_js_1.dailyRefusalWords,
        passBudgetMs: 60_000,
        maxItemsPerPass,
    });
    /** The authority `start` signed last. */
    const lastAuthority = { id: '' };
    const start = async (owner) => {
        const scheduleId = (0, node_crypto_1.randomUUID)();
        const schedules = new schedules_js_1.PostgresSchedules(runtime, daily_step_js_1.recurrence, [
            daily_step_js_1.TEST_DAILY_KIND,
        ]);
        await schedules.save(owner.context, {
            companyId: agent_world_js_1.COMPANY,
            scheduleId,
            kind: daily_step_js_1.TEST_DAILY_KIND,
            rule: { at: '08:00', start: '2026-01-01' },
            payload: {},
            expectedRevision: 0,
        });
        const authority = await new standing_authority_js_1.PostgresStandingAuthorities(runtime).prepare(owner.context, {
            companyId: agent_world_js_1.COMPANY,
            scheduleId,
            scheduleRevision: 1,
            allowed: [entry(exports.UPDATE), entry((0, arrange_js_1.op)('item_update')), ...reads],
        });
        await desk.sign(owner, agent_world_js_1.COMPANY, authority);
        lastAuthority.id = authority;
        return scheduleId;
    };
    const list = async (scheduleId, day) => {
        await admin.query(`UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-interval '1 minute',
                  armed_at=clock_timestamp()-interval '1 day' WHERE schedule_id=$1`, [scheduleId, day]);
        await (0, schedule_work_js_1.runSchedulePass)({ ...(0, schedules_js_1.postgresScheduleWorkPort)(worker), scopes: async () => [scope] }, {
            kinds: [(0, daily_work_js_1.dailyListing)(work, items, daily_items_js_1.dailyRefusalWords)],
            recurrence: () => ({
                key: '2099-01-01',
                dueAt: new Date(Date.now() + 86_400_000),
            }),
            passBudgetMs: 60_000,
        });
    };
    const rows = async (scheduleId) => (await admin.query('SELECT record_id AS record, state, reason FROM platform.daily_items WHERE schedule_id=$1 ORDER BY occurrence_key, record_id', [scheduleId])).rows;
    const written = async () => Number((await admin.query(`SELECT count(*) AS n FROM platform.trust_action_invocations
                WHERE outcome='SUCCEEDED' AND execution_principal_kind='AUTOMATION' AND action_id=$1`, [exports.UPDATE])).rows[0].n);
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
