"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.VISIT = exports.TASK = exports.MACHINE = exports.JOB = exports.COMPANY = exports.names = exports.roleReadsWorld = void 0;
exports.roleReadsWorldOf = roleReadsWorldOf;
/**
 * READ-SCOPE-1 on PostgreSQL: Ana sees everything; Ben has the role
 * "Technician" and is linked to a person record. Both ask through the real
 * gateways, with the policy read live.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
Object.defineProperty(exports, "COMPANY", { enumerable: true, get: function () { return agent_world_js_1.COMPANY; } });
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
Object.defineProperty(exports, "JOB", { enumerable: true, get: function () { return role_reads_fixture_js_1.JOB; } });
Object.defineProperty(exports, "MACHINE", { enumerable: true, get: function () { return role_reads_fixture_js_1.MACHINE; } });
Object.defineProperty(exports, "TASK", { enumerable: true, get: function () { return role_reads_fixture_js_1.TASK; } });
Object.defineProperty(exports, "VISIT", { enumerable: true, get: function () { return role_reads_fixture_js_1.VISIT; } });
const time_clock_world_js_1 = require("./time-clock-world.js");
const roleReadsWorld = (name, ...changes) => roleReadsWorldOf(name, (0, role_reads_fixture_js_1.roleReadsRelease)(...changes));
exports.roleReadsWorld = roleReadsWorld;
async function roleReadsWorldOf(name, release) {
    const w = await (0, time_clock_world_js_1.timeWorld)(name, release);
    await w.link(w.ana);
    await w.link(w.ben);
    const at = [w.tenant, w.environment];
    /** The keys of a person's roles become what the company calls them. */
    const roleKey = async (who, key) => w.admin.query(`UPDATE platform.current_policy_roles r
          SET role_key = CASE WHEN $4::text IS NULL THEN 'demo-' || r.role_id::text
                              ELSE 'staff-business:' || $4 || ':' || r.role_id::text END
         FROM platform.current_policy_memberships m
        WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
          AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`, [...at, who.principal, key]);
    await roleKey(w.ben, role_reads_fixture_js_1.TECHNICIAN);
    /** One more role with all that Ana may, held in one company alone. */
    const alsoHolds = async (who, key, company) => {
        const { rows } = await w.admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       SELECT $1, $2, id, 'staff-business:' || $3 || ':' || id::text FROM (SELECT gen_random_uuid() AS id) made
       RETURNING role_id`, [...at, key]);
        const role = rows[0].role_id;
        await w.admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
       SELECT DISTINCT g.tenant_id, g.environment_id, $3::uuid, g.permission_id, g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
        WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $4
          AND m.revoked_at IS NULL AND g.revoked_at IS NULL`, [...at, role, w.ana.principal]);
        await w.admin.query(`INSERT INTO platform.current_policy_memberships
         (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1, $2, gen_random_uuid(), $3, $4, $5)`, [...at, who.principal, role, company]);
    };
    /** The person holds these roles and no other, each with some of what Ana
     * may do, in every company. */
    const holdsOnly = async (who, ...roles) => {
        const { rows } = await w.admin.query(`SELECT DISTINCT g.permission_id, g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id, environment_id, role_id)
        WHERE tenant_id = $1 AND environment_id = $2 AND m.principal_id = $3
          AND m.revoked_at IS NULL AND g.revoked_at IS NULL`, [...at, w.ana.principal]);
        await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`, [...at, who.principal]);
        for (const { key, may } of roles) {
            const held = rows.filter((row) => may(row.permission_id));
            strict_1.default.ok(held.length > 0, key);
            const role = (0, node_crypto_1.randomUUID)();
            await w.admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
         VALUES ($1, $2, $3::uuid, 'staff-business:' || $4 || ':' || $3::text)`, [...at, role, key]);
            await w.admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         SELECT $1, $2, $3, * FROM unnest($4::text[], $5::text[])`, [
                ...at,
                role,
                held.map((row) => row.permission_id),
                held.map((row) => row.resource_id),
            ]);
            await w.admin.query(`INSERT INTO platform.current_policy_memberships
           (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
         VALUES ($1, $2, gen_random_uuid(), $3, $4, NULL)`, [...at, who.principal, role]);
        }
    };
    const invoke = (who, local, input, key) => w.invoke(who.actor, local, input, key);
    const made = async (local, values, links = {}, who = w.ana, company = agent_world_js_1.COMPANY) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const result = await invoke(who, `${local}_create`, {
            recordId,
            legalEntityId: company,
            values: Object.fromEntries(Object.entries(values).map(([k, v]) => [(0, role_reads_fixture_js_1.field)(`${local}_${k}`), v])),
            relations: Object.fromEntries(Object.entries(links).map(([k, v]) => [(0, role_reads_fixture_js_1.relation)(`${local}_${k}`), v])),
        });
        strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return recordId;
    };
    const ask = (who, queryId, args) => w.run(who.actor, (view) => w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: 'northstar.semantic-query-request/v1',
        queryId: `${agent_world_js_1.NS}:query.${queryId}`,
        arguments: args,
    }));
    const get = async (who, local, recordId, company = agent_world_js_1.COMPANY) => (await ask(who, `${local}_get`, { recordId, [(0, time_clock_world_js_1.SCOPE)(local)]: company }))
        .records[0] ?? null;
    const list = (who, local, more = {}, company = agent_world_js_1.COMPANY) => ask(who, `${local}_list`, {
        [`${agent_world_js_1.NS}:parameter.${local}_list_legal_entity_scope`]: company,
        includeArchived: false,
        list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 25,
            relationLabels: [],
            schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            ...more,
        },
    });
    const said = (work) => (0, time_clock_world_js_1.outcome)(work);
    const revisionOf = async (local, recordId) => (await get(w.ana, local, recordId)).revision;
    const act = async (who, local, verb, recordId, more = {}, key) => invoke(who, `${local}_${verb}`, {
        recordId,
        expectedRevision: await revisionOf(local, recordId),
        ...more,
    }, key);
    return {
        ...w,
        roleKey,
        alsoHolds,
        holdsOnly,
        made,
        ask,
        get,
        list,
        said,
        act,
        invokeAs: invoke,
    };
}
const names = (result, local) => result.records.map((one) => one.values[(0, role_reads_fixture_js_1.field)(`${local}_name`)]).sort();
exports.names = names;
