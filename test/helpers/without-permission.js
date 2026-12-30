"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withoutPermission = withoutPermission;
const node_crypto_1 = require("node:crypto");
const time_clock_world_js_1 = require("./time-clock-world.js");
/** Moves the person to a role with every demo grant except `permission`. */
async function withoutPermission(w, who, permission) {
    const role = (0, node_crypto_1.randomUUID)();
    await w.admin.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`, [w.tenant, w.environment, role, `without-${role}`]);
    await w.admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND g.permission_id <> $5
       ON CONFLICT DO NOTHING`, [w.tenant, w.environment, role, who.principal, permission]);
    await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
      WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [w.tenant, w.environment, who.principal]);
    await w.admin.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)`, [w.tenant, w.environment, who.principal, role]);
    return async () => {
        await w.admin.query(`UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`, [w.tenant, w.environment, who.principal, role]);
        await (0, time_clock_world_js_1.memberships)(w, who, [null]);
    };
}
