"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BUSINESS_CALENDAR = exports.COMPANY = exports.NS = void 0;
exports.seededId = seededId;
exports.withAgentWorlds = withAgentWorlds;
exports.worldOver = worldOver;
/**
 * The arranged world the operations agent is tested and measured in: a fresh,
 * uniquely named PostgreSQL container running the composed application on the
 * `distributor` seed (the profile `pnpm dev` serves), plus the governed
 * arrange steps the ten pre-registered tasks start from.
 *
 * Arrangement goes through the same operation gateway the UI uses, on channel
 * `UI`, as the demo manager. It never goes through the agent, so a task's
 * starting state cannot depend on the thing being measured.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const seed_js_1 = require("../../packages/domain/src/app/seed.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const price_demo_notebook_js_1 = require("../helpers/price-demo-notebook.js");
const postgres_js_1 = require("../helpers/postgres.js");
const prepared_template_js_1 = require("../helpers/prepared-template.js");
exports.NS = 'northstar.app';
exports.COMPANY = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
exports.BUSINESS_CALENDAR = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE;
/** A seeded master's record id, by the name it is seeded with. */
function seededId(name) {
    const found = (0, seed_js_1.composedApplicationSeed)('distributor').find((record) => Object.values(record.values).includes(name));
    if (!found)
        throw new Error(`no seeded record named ${name}`);
    return found.recordId;
}
const MIGRATED_DATABASE = 'agent_migrated';
const BASE_DATABASE = 'agent_base';
const TENANT_SLUG = 'agent-world';
/**
 * One PostgreSQL container, with a migration-only template for fresh installs
 * and a seeded descendant for normal worlds. Migration roles are cluster-wide,
 * so both templates share the same migration history.
 */
async function withAgentWorlds(label, run, prepare) {
    return (0, postgres_js_1.withEphemeralPostgres)(label, async ({ connection, pool }) => {
        const url = (database) => `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${database}`;
        await pool.query(`CREATE DATABASE ${MIGRATED_DATABASE}`);
        const migrated = new pg_1.default.Pool({
            ...connection,
            database: MIGRATED_DATABASE,
        });
        try {
            await (0, composed_application_runtime_js_1.migrate)(migrated, 'db/migrations');
        }
        finally {
            await migrated.end();
        }
        await pool.query(`CREATE DATABASE ${BASE_DATABASE} TEMPLATE ${MIGRATED_DATABASE}`);
        const base = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl: url(BASE_DATABASE),
            port: 0,
            seedProfile: 'distributor',
            tenantSlug: TENANT_SLUG,
        });
        try {
            await (0, price_demo_notebook_js_1.priceDemoNotebook)(base.runtime);
            await prepare?.(worldOver(base.runtime, BASE_DATABASE, url(BASE_DATABASE), TENANT_SLUG));
        }
        finally {
            await base.close();
        }
        // CI-SPEED-1: later worlds over the same compiled application bytes
        // are clones of a prepared template. CI-SPEED-2 (review M1): the first
        // world of each key is opened the old way, in place, so its test runs on
        // the very runtime that installed the release; the template is made on
        // the second request for that key.
        const migrations = (0, prepared_template_js_1.migrationsDigest)('db/migrations');
        const keysSeen = new Set();
        const templates = (0, prepared_template_js_1.preparedTemplates)({
            admin: pool,
            base: BASE_DATABASE,
            fingerprintOf: async (databaseName) => {
                const reader = new pg_1.default.Pool({ ...connection, database: databaseName });
                try {
                    return await (0, prepared_template_js_1.databaseFingerprint)(reader);
                }
                finally {
                    await reader.end();
                }
            },
        });
        return run({
            async fresh(name, compiledApplication, { freshInstall = false } = {}) {
                const databaseName = `agent_${name.toLowerCase().replaceAll(/[^a-z0-9]+/g, '_')}_${(0, node_crypto_1.randomUUID)().slice(0, 8)}`;
                const applicationDigest = compiledApplication === undefined || freshInstall
                    ? undefined
                    : (0, prepared_template_js_1.plainJsonDigest)(compiledApplication);
                const key = applicationDigest === undefined
                    ? undefined
                    : (0, prepared_template_js_1.preparedTemplateKey)(applicationDigest, migrations);
                const firstOfKey = key !== undefined && !keysSeen.has(key);
                if (key !== undefined)
                    keysSeen.add(key);
                let preparedFrom;
                if (key === undefined || firstOfKey) {
                    const template = freshInstall ? MIGRATED_DATABASE : BASE_DATABASE;
                    await pool.query(`CREATE DATABASE ${databaseName} TEMPLATE ${template}`);
                }
                else {
                    preparedFrom = (await templates.clone(key, databaseName, async (templateName) => {
                        const opened = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                            compiledApplication,
                            databaseUrl: url(templateName),
                            tenantSlug: TENANT_SLUG,
                        });
                        await opened.close();
                        await settleConnections(pool, templateName);
                    })).databaseName;
                }
                const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                    compiledApplication,
                    databaseUrl: url(databaseName),
                    tenantSlug: TENANT_SLUG,
                });
                // A world is dropped when closed: the development set makes about
                // seventy, and the container's volume holds only a few dozen.
                return Object.assign(worldOver(runtime, databaseName, url(databaseName), TENANT_SLUG), {
                    compiledApplication,
                    ...(preparedFrom === undefined ? {} : { preparedFrom }),
                    ...(firstOfKey ? { installedInPlace: true } : {}),
                    close: async () => {
                        await runtime.close();
                        await dropWorldDatabase(pool, databaseName);
                    },
                });
            },
        });
    }, { dataSizeMegabytes: 2048 });
}
/**
 * CI-FLAKES-1 (class C): `pg.Pool.end()` resolves once it has *asked* each
 * client to end, not once the backend has gone; a test's own pool (`new
 * pg.Pool({ connectionString: world.databaseUrl })`, no 'error' listener) can
 * still hold a half-closed socket here. Dropping WITH (FORCE) at that moment
 * terminates the departing backend, its FATAL 57P01 reaches the pool's idle
 * listener, and the pool re-emits it as an uncaught exception in whichever
 * test is running (booking-slot-tracked, run 48558661314). So the drop first
 * lets the backends that are already leaving leave (the race needs
 * milliseconds, so the wait is bounded at 2 s, below pg-pool's default
 * idleTimeoutMillis of 10 s: a test that never ends its pool must not have its
 * idle client time out by itself inside the wait). FORCE stays the last
 * resort for a connection that is genuinely still open, which still surfaces.
 */
async function dropWorldDatabase(pool, databaseName) {
    await waitForDepartures(pool, databaseName);
    await pool.query(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
}
/** Lets backends that are already leaving a database leave (at most 2 s). */
async function waitForDepartures(pool, databaseName) {
    const settleBy = performance.now() + 2_000;
    for (;;) {
        const { rows } = await pool.query('SELECT count(*)::int AS live FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()', [databaseName]);
        if (rows[0].live === 0 || performance.now() >= settleBy)
            return rows[0].live;
        await new Promise((resolve) => setTimeout(resolve, 25));
    }
}
/**
 * CI-SPEED-1: a template is copied only with no session connected to it. The
 * runtime that prepared it is closed; a backend still open after the bounded
 * wait is an error, never silently terminated.
 */
async function settleConnections(pool, databaseName) {
    const live = await waitForDepartures(pool, databaseName);
    if (live !== 0)
        throw new Error(`PREPARED_TEMPLATE_BUSY: ${String(live)} session(s) still connected to ${databaseName} after its runtime closed`);
}
function worldOver(runtime, databaseName, databaseUrl = '', tenantSlug = TENANT_SLUG, companyId = exports.COMPANY) {
    const headers = (actor) => ({
        headers: { cookie: `northstar-demo-actor=${actor}` },
    });
    const invoke = (local, input, options = {}) => runtime.entry.run(headers(options.actor ?? 'manager'), async (view) => {
        await options.afterAdmission?.();
        const operationId = `${exports.NS}:operation.${local}`;
        const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((value) => value.operationId === operationId);
        if (!operation)
            throw new Error(`no operation ${operationId}`);
        return runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: options.idempotencyKey ?? (0, node_crypto_1.randomUUID)(),
            confirmationGrant: operation.confirmation === 'humanRequired'
                ? runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                : null,
        }, runtime.operationMediation.issueInvocation(view, options.channel ?? 'UI'));
    });
    const create = async (local, values, relations = {}, recordId = (0, node_crypto_1.randomUUID)()) => {
        const result = await invoke(`${local}_create`, {
            recordId,
            legalEntityId: companyId,
            values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                `${exports.NS}:field.${local}_${name}`,
                value,
            ])),
            relations: Object.fromEntries(Object.entries(relations).map(([name, value]) => [
                `${exports.NS}:relation.${local}_${name}`,
                value,
            ])),
        });
        if (result.outcome !== 'succeeded' || !result.readBack)
            throw new Error(`arrange create ${local} withheld`);
        return result.readBack;
    };
    const read = (local, recordId) => runtime.entry.run(headers('manager'), async (view) => {
        const result = await runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${exports.NS}:query.${local}_get`,
            arguments: {
                recordId,
                [`${exports.NS}:parameter.${local}_get_legal_entity_scope`]: companyId,
            },
        });
        const record = result.records[0];
        if (!record)
            throw new Error(`no ${local} ${recordId}`);
        return record;
    });
    const list = (queryId, filters = {}) => runtime.entry.run(headers('manager'), async (view) => {
        const local = queryId.split(':query.')[1];
        const rows = [];
        let cursor = null;
        do {
            const result = await runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: {
                    includeArchived: false,
                    [`${exports.NS}:parameter.${local}_legal_entity_scope`]: companyId,
                    list: {
                        cursor,
                        matchMode: 'substring',
                        pageSize: 100,
                        relationLabels: [],
                        schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [],
                        ...(filters.fieldFilters && filters.fieldFilters.length > 0
                            ? { fieldFilters: [...filters.fieldFilters] }
                            : {}),
                        ...(filters.parentScope
                            ? { parentScope: filters.parentScope }
                            : {}),
                    },
                },
            });
            rows.push(...result.records);
            cursor = result.listCoverage?.nextCursor ?? null;
        } while (cursor);
        return rows;
    });
    return {
        runtime,
        databaseName,
        databaseUrl,
        tenantSlug,
        invoke,
        create,
        read,
        list,
    };
}
