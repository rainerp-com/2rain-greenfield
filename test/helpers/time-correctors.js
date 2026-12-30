"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.nameFor = void 0;
exports.named = named;
/**
 * CLOCK-FIX-1: a person named for a right, as a published role that names it
 * and is given to them does.
 */
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
/** Gives a person a role that names these rights, in one company (null: in
 * all), as a published role does; the answer takes it away again. */
async function named(w, who, grants, company = agent_world_js_1.COMPANY, key = 'time-corrector') {
    const role = (0, node_crypto_1.randomUUID)();
    await w.admin.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [
        w.tenant,
        w.environment,
        role,
        key === 'staff-owner' ? key : `${key}-${role}`,
    ]);
    for (const [permission, type] of grants)
        await w.admin.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)', [w.tenant, w.environment, role, permission, `${agent_world_js_1.NS}:entity.${type}`]);
    await w.admin.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,gen_random_uuid(),$3,$4,$5)', [w.tenant, w.environment, who.principal, role, company]);
    return () => w.admin.query('UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp() WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4)', [w.tenant, w.environment, who.principal, role]);
}
/** Named to correct the time of these record types. */
const nameFor = (w, who, types) => named(w, who, types.map((local) => [`${agent_world_js_1.NS}:permission.${local}_correct_time`, local]));
exports.nameFor = nameFor;
