"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.headers = exports.SCOPE = exports.WRITE_PERMISSION = exports.ENTRIES_METRIC = exports.ENTRIES_PERMISSION = exports.ENTRIES = exports.op = exports.DELIVERY = exports.REPAIR = void 0;
exports.outcome = outcome;
exports.workLogWorld = workLogWorld;
exports.memberships = memberships;
/**
 * WORK-LOG slice 1: the PostgreSQL harness. One container per file; each
 * world is the composed application on the Customize-built Repair order and
 * Delivery time blocks. Two people: Ana Ruiz (the demo manager) and Ben Okafor
 * (the demo buyer), each a staff account linked to a Worker party. A second
 * company is created for the company-boundary checks. The clock is the
 * injectable `north_star_internal.worklog_now()`.
 */
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const work_log_fixture_js_1 = require("./work-log-fixture.js");
exports.REPAIR = 'custom_repair_order';
exports.DELIVERY = 'custom_delivery';
const op = (local) => `${local}_log_add`;
exports.op = op;
const ENTRIES = (local) => `${agent_world_js_1.NS}:query.${local}_work_log`;
exports.ENTRIES = ENTRIES;
const ENTRIES_PERMISSION = (local) => `${agent_world_js_1.NS}:permission.${local}_work_log`;
exports.ENTRIES_PERMISSION = ENTRIES_PERMISSION;
const ENTRIES_METRIC = (local) => `${agent_world_js_1.NS}:metric.${local}_work_log`;
exports.ENTRIES_METRIC = ENTRIES_METRIC;
const WRITE_PERMISSION = (local) => `${agent_world_js_1.NS}:permission.${local}_log_write`;
exports.WRITE_PERMISSION = WRITE_PERMISSION;
const SCOPE = (local) => `${agent_world_js_1.NS}:parameter.${local}_get_legal_entity_scope`;
exports.SCOPE = SCOPE;
const headers = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
exports.headers = headers;
let worlds;
let release;
let running;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('work-log', async (w) => {
            worlds = w;
            ready();
            await new Promise((done) => (release = done));
        }).catch(failed);
    });
});
const opened = new Set();
(0, node_test_1.after)(async () => {
    for (const w of opened)
        await w.close();
    release?.();
    await running;
});
/** A refused operation's reason, or 'succeeded'. */
async function outcome(work) {
    try {
        await work;
        return 'succeeded';
    }
    catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}
async function workLogWorld(name, compiled = (0, work_log_fixture_js_1.workLogRelease)()) {
    const world = (await worlds.fresh(name, compiled));
    const url = new URL(world.databaseUrl);
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl, max: 4 });
    const runtimePool = new pg_1.default.Pool({
        host: url.hostname,
        port: Number(url.port),
        database: url.pathname.slice(1),
        user: 'north_star_runtime',
        max: 2,
    });
    runtimePool.on('error', () => undefined);
    const run = (actor, body) => world.runtime.entry.run((0, exports.headers)(actor), body);
    const principalOf = (actor) => run(actor, async (view) => view.principalId);
    const scope = await run('manager', async (view) => ({
        tenant: view.tenantId,
        environment: view.environmentId,
    }));
    const tenant = scope.tenant;
    const environment = scope.environment;
    const companyB = (0, node_crypto_1.randomUUID)();
    const created = await world.invoke('legal_entity_create', {
        recordId: companyB,
        values: {
            [`${agent_world_js_1.NS}:field.legal_entity_code`]: 'TC-B',
            [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Company B',
            [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
            [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
        },
    });
    if (created.outcome !== 'succeeded')
        throw new Error('company B was not created');
    await admin.query(`CREATE TABLE IF NOT EXISTS public.worklog_test_clock (instant timestamptz, gate boolean NOT NULL DEFAULT false);
     GRANT SELECT ON public.worklog_test_clock TO PUBLIC;
     INSERT INTO public.worklog_test_clock VALUES (NULL, false);
     CREATE OR REPLACE FUNCTION north_star_internal.worklog_now() RETURNS timestamptz LANGUAGE plpgsql VOLATILE
       SET search_path = pg_catalog, pg_temp AS $$
       DECLARE i timestamptz; g boolean; BEGIN
         SELECT instant, gate INTO i, g FROM public.worklog_test_clock;
         IF g THEN PERFORM pg_advisory_lock_shared(4242); PERFORM pg_advisory_unlock_shared(4242); END IF;
         RETURN coalesce(i, clock_timestamp()); END $$;`);
    const person = async (actor, display) => {
        const principal = await principalOf(actor);
        await admin.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES($1,$2,$3,$4,$5,'attended','active') ON CONFLICT DO NOTHING`, [tenant, environment, principal, (0, node_crypto_1.randomBytes)(32), display]);
        return { actor, principal, name: display, worker: '' };
    };
    const ana = await person('manager', 'Ana Ruiz');
    const ben = await person('buyer', 'Ben Okafor');
    const party = async (label) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const made = await world.invoke('party_create', {
            recordId,
            values: {
                [`${agent_world_js_1.NS}:field.party_name`]: label,
                [`${agent_world_js_1.NS}:field.party_number`]: `W-${recordId.slice(0, 8)}`,
            },
            relations: {},
        });
        if (made.outcome !== 'succeeded')
            throw new Error('party not created');
        const role = await world.invoke('party_role_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: {
                [`${agent_world_js_1.NS}:field.party_role_kind`]: `${agent_world_js_1.NS}:option.worker`,
                [`${agent_world_js_1.NS}:field.party_role_status`]: `${agent_world_js_1.NS}:option.active`,
            },
            relations: { [`${agent_world_js_1.NS}:relation.party_role_party`]: recordId },
        });
        if (role.outcome !== 'succeeded')
            throw new Error('worker role not created');
        return recordId;
    };
    const link = async (who) => {
        const worker = await party(`${who.name} worker ${(0, node_crypto_1.randomUUID)().slice(0, 4)}`);
        await admin.query(`UPDATE platform.staff_record_links SET unlinked_at=clock_timestamp(), unlinked_by=$4
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND unlinked_at IS NULL`, [tenant, environment, who.principal, ana.principal]);
        await admin.query(`INSERT INTO platform.staff_record_links(tenant_id,environment_id,principal_id,entity_id,record_id,linked_by)
       VALUES($1,$2,$3,$4,$5,$6)`, [
            tenant,
            environment,
            who.principal,
            `${agent_world_js_1.NS}:entity.party`,
            worker,
            ana.principal,
        ]);
        who.worker = worker;
        return worker;
    };
    const invoke = (actor, local, input, idempotencyKey) => world.invoke(local, input, {
        actor,
        ...(idempotencyKey ? { idempotencyKey } : {}),
    });
    const result = (r) => r.capabilityResult;
    const made = {
        world,
        admin,
        runtimePool,
        tenant,
        environment,
        companyB,
        ana,
        ben,
        async clock(instant) {
            await admin.query('UPDATE public.worklog_test_clock SET instant=$1', [
                instant,
            ]);
        },
        async record(local, label, company = agent_world_js_1.COMPANY, recordId = (0, node_crypto_1.randomUUID)()) {
            const made = await world.invoke(`${local}_create`, {
                recordId,
                legalEntityId: company,
                values: { [`${agent_world_js_1.NS}:field.${local}_name`]: label },
                relations: {},
            });
            if (made.outcome !== 'succeeded')
                throw new Error(`no ${local} created`);
            return recordId;
        },
        invoke,
        async add(who, local, recordId, arguments_, key) {
            return result(await invoke(who.actor, (0, exports.op)(local), { recordId, arguments: arguments_ }, key));
        },
        async entries(actor, local, recordId, company = agent_world_js_1.COMPANY) {
            return run(actor, async (view) => {
                const read = await world.runtime.queryGateway.invoke(view, {
                    schemaVersion: 'northstar.semantic-query-request/v1',
                    queryId: (0, exports.ENTRIES)(local),
                    arguments: { recordId, [(0, exports.SCOPE)(local)]: company },
                });
                return (read.records[0]?.values[(0, exports.ENTRIES_METRIC)(local)] ?? []);
            });
        },
        run,
        asRuntime(actor, body) {
            return run(actor, (view) => (0, request_context_js_1.withTrustedRequestRead)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (client) => body(client, view)));
        },
        asRuntimeWrite(actor, body) {
            return run(actor, (view) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (client) => body(client, view), 'read committed'));
        },
        async entryRows() {
            return (await admin.query('SELECT * FROM platform.work_log_entries WHERE tenant_id=$1 ORDER BY entry_no, entry_id', [tenant])).rows;
        },
        link,
        async close() {
            if (!opened.delete(made))
                return;
            await admin.end();
            await runtimePool.end();
            await world.close();
        },
    };
    opened.add(made);
    return made;
}
/** Moves the person's demo membership to exactly these companies (null: tenant-wide). */
async function memberships(w, who, companies) {
    const { rows } = await w.admin.query(`SELECT m.role_id FROM platform.current_policy_memberships m
       JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND r.role_key LIKE 'local-demo%'
      ORDER BY m.granted_at LIMIT 1`, [w.tenant, w.environment, who.principal]);
    const role = rows[0].role_id;
    await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [w.tenant, w.environment, who.principal]);
    for (const company of companies)
        await w.admin.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)
       ON CONFLICT (tenant_id,environment_id,principal_id,role_id,legal_entity_id) DO UPDATE SET revoked_at=NULL`, [w.tenant, w.environment, who.principal, role, company]);
}
