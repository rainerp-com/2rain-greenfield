"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.chainLabel = exports.CHAINS = exports.errorBody = exports.relation = exports.field = exports.id = void 0;
exports.inChain = inChain;
// P2P-2 PROGRESS-CHAIN suite setup shared by test/postgres/progress-chain*.test.ts:
// one ephemeral database per declared chain (design read amendment 2), the
// chain fixture installed, and the gateway and SQL helpers the subtests use.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const postgres_js_1 = require("./postgres.js");
const progress_chain_js_1 = require("../fixtures/progress-chain.js");
const id = (kind, name) => 'northstar.app:' + kind + '.' + name;
exports.id = id;
const field = (name) => (0, exports.id)('field', name);
exports.field = field;
const relation = (name) => (0, exports.id)('relation', name);
exports.relation = relation;
const errorBody = async (promise) => promise.then(() => null, (err) => JSON.stringify({
    code: err.code,
    message: err.message,
    subjectId: err.subjectId,
}));
exports.errorBody = errorBody;
async function openSuite(t, names, label, pool, c, authored = (0, progress_chain_js_1.progressChainFixture)(names)) {
    const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
    const initial = (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored));
    const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'progress-chain', {
        compiledApplication: initial,
    });
    const runtimes = [runtime];
    let world = (0, agent_world_js_1.worldOver)(runtime, String(c.database));
    const sourceType = (0, progress_chain_js_1.local)(names.source);
    const kinds = {
        receive: (0, progress_chain_js_1.local)(names.receive),
        giveBack: (0, progress_chain_js_1.local)(names.giveBack),
        bill: (0, progress_chain_js_1.local)(names.bill),
        credit: (0, progress_chain_js_1.local)(names.credit),
        reverse: (0, progress_chain_js_1.local)(names.reverse),
    };
    const table = (type) => 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', (0, exports.id)('entity', type));
    const createCompany = async (code) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const created = await world.invoke('legal_entity_create', {
            recordId,
            values: {
                [(0, exports.field)('legal_entity_code')]: code,
                [(0, exports.field)('legal_entity_name')]: code,
                [(0, exports.field)('legal_entity_status')]: (0, exports.id)('option', 'legal_entity_status_active'),
                [(0, exports.field)('legal_entity_is_default')]: false,
            },
        });
        strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
        return recordId;
    };
    const create = async (type, values, relations = {}, company = agent_world_js_1.COMPANY) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const result = await world.invoke(type + '_create', {
            recordId,
            legalEntityId: company,
            values,
            relations,
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return recordId;
    };
    const header = (type, company = agent_world_js_1.COMPANY) => create(type, { [(0, exports.field)(type + '_name')]: (0, node_crypto_1.randomUUID)() }, {}, company);
    const line = (type, parent, qty, authority, company = agent_world_js_1.COMPANY, unit = 'each') => create(type + '_lines', {
        [(0, exports.field)(type + '_lines_line_number')]: '1',
        [(0, exports.field)(type + '_lines_hours')]: qty,
        [(0, exports.field)(type + '_lines_unit')]: unit,
    }, {
        [(0, exports.relation)(type + '_lines_parent')]: parent,
        ...(authority && {
            [(0, exports.relation)(type + '_lines_authority')]: authority,
        }),
    }, company);
    const order = async (qty = '100', company = agent_world_js_1.COMPANY) => line(sourceType, await header(sourceType, company), qty, undefined, company);
    const draft = async (type, src, qty, company = agent_world_js_1.COMPANY, unit = 'each') => {
        const recordId = await header(type, company);
        await line(type, recordId, qty, src, company, unit);
        return { type, recordId, revision: 1 };
    };
    const move = async (d, action) => {
        const result = await world.invoke(d.type + '_action_' + action, { recordId: d.recordId, expectedRevision: d.revision }, { idempotencyKey: (0, node_crypto_1.randomUUID)(), channel: 'UI' });
        d.revision += 1;
        return result;
    };
    // Issue a new document of `type` for `qty` against `src`.
    const post = async (type, src, qty) => {
        const d = await draft(type, src, qty);
        const refused = await (0, exports.errorBody)(move(d, 'issue'));
        strict_1.default.equal(refused, null, type + ' ' + qty);
        return d;
    };
    const refusedPost = async (type, src, qty) => {
        const d = await draft(type, src, qty);
        const refused = await (0, exports.errorBody)(move(d, 'issue'));
        return refused ?? '';
    };
    const nets = async (src) => Object.fromEntries((await pool.query(`SELECT split_part(measure_id,'measure.',2) AS measure, trim_scale(sum(quantity))::text AS net
                     FROM platform.progress_allocations WHERE source_line_id=$1 GROUP BY 1`, [src])).rows.map((r) => [r.measure, r.net]));
    const manager = {
        headers: { cookie: 'northstar-demo-actor=manager' },
    };
    const staged = (measure, recordId) => remaining(sourceType + '_' + measure + '_remaining', recordId);
    const readRemaining = (key, recordId) => runtime.entry.run(manager, (view) => runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: (0, exports.id)('query', key),
        arguments: {
            recordId,
            [(0, exports.id)('parameter', key + '_legal_entity_scope')]: agent_world_js_1.COMPANY,
        },
    }));
    const remaining = async (key, recordId) => {
        const result = await readRemaining(key, recordId);
        strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
        const { cap, consumed, remaining } = result.records[0].values[(0, exports.field)(key)];
        return { cap, consumed, remaining };
    };
    const pinOf = (of) => of.entry.run(manager, async (view) => ({
        tenant: view.tenantId,
        environment: view.environmentId,
        actor: view.principalId,
        release: view.release.releaseId,
        fence: view.pointer.fence,
    }));
    const pin = await pinOf(runtime);
    // The callable definer, independently of gateway filtering.
    const sqlRead = async (measure, recordId, company = agent_world_js_1.COMPANY, probe = {}) => {
        const { release, fence } = probe.at ?? pin;
        const conn = await pool.connect();
        try {
            await conn.query('BEGIN');
            if (probe.revoke) {
                const revoked = await conn.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL', [pin.tenant, pin.environment, probe.revoke]);
                strict_1.default.ok(revoked.rowCount, probe.revoke);
            }
            await conn.query('SET LOCAL ROLE north_star_runtime');
            await conn.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [pin.tenant, pin.environment, pin.actor]);
            return (await conn.query('SELECT platform.progress_remaining($1,$2,$3,$4,$5,$6) AS answer', [
                release,
                fence,
                (0, exports.id)('query', sourceType + '_' + measure + '_remaining'),
                company,
                recordId,
                probe.whole ? 0 : null,
            ])).rows[0].answer;
        }
        finally {
            await conn.query('ROLLBACK');
            conn.release();
        }
    };
    const withoutReadGrant = async (type, check) => {
        const permission = (0, exports.id)('permission', type + '_read');
        const revoked = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id', [pin.tenant, pin.environment, permission]);
        try {
            strict_1.default.ok(revoked.rowCount, permission);
            await check();
        }
        finally {
            await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])', [
                pin.tenant,
                pin.environment,
                permission,
                revoked.rows.map((r) => r.role_id),
            ]);
        }
    };
    return {
        t,
        label,
        names,
        pool,
        authored,
        initial,
        databaseUrl,
        runtime,
        get world() {
            return world;
        },
        sourceType,
        kinds,
        table,
        createCompany,
        header,
        line,
        order,
        draft,
        move,
        post,
        refusedPost,
        nets,
        staged,
        remaining,
        readRemaining,
        pin,
        pinOf,
        sqlRead,
        withoutReadGrant,
        // Later calls go through `next` (a successor release).
        use: (next) => {
            runtimes.push(next);
            world = (0, agent_world_js_1.worldOver)(next, String(c.database));
        },
        close: async () => {
            for (const open of runtimes.reverse())
                await open.close();
        },
    };
}
exports.CHAINS = [progress_chain_js_1.SALES_CHAIN, progress_chain_js_1.FABRICATOR_CHAIN];
const chainLabel = (names) => names === progress_chain_js_1.SALES_CHAIN ? 'sales chain' : 'fabricator chain';
exports.chainLabel = chainLabel;
// The caller declares the node:test test (evidence is attributed to the file
// that declares it); this runs one chain's database and body inside it.
async function inChain(t, names, body, authored) {
    await (0, postgres_js_1.withEphemeralPostgres)('progress-chain', async ({ connection: c, pool }) => {
        const suite = await openSuite(t, names, (0, exports.chainLabel)(names), pool, c, authored);
        try {
            await body(suite);
        }
        finally {
            await suite.close();
        }
    }, 
    // TRAIN-8: each chain installs the release lineage and successor
    // releases; the train's longer lineage filled the default 256 MB (CI).
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
