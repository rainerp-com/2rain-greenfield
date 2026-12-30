"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIFT_LIMIT = exports.ADD_LIMIT = exports.COMPANY_PAGE = void 0;
exports.notAnOwner = notAnOwner;
/**
 * AI-BASE-1: a person of the demo who is no owner of the business, and the
 * words on the buttons only an owner has. Playwright loads this file itself, so
 * it takes nothing from the packages.
 */
const node_crypto_1 = require("node:crypto");
const OWNERS = 'northstar.runtime:permission.ai_employee_manage';
exports.COMPANY_PAGE = 'northstar.app:surface.legal_entity_detail';
exports.ADD_LIMIT = 'Hold the AI back';
exports.LIFT_LIMIT = 'Remove limit';
/** Every right there is from now on, but the one that makes an owner. */
async function notAnOwner(pool, scope, principalId) {
    const at = [scope.tenantId, scope.environmentId];
    const role = (0, node_crypto_1.randomUUID)();
    await pool.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND revoked_at IS NULL', [principalId]);
    await pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'all-but-owner')", [...at, role]);
    await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,permission_id,resource_id FROM platform.current_policy_permission_grants
      WHERE revoked_at IS NULL AND tenant_id=$1 AND permission_id<>$4`, [...at, role, OWNERS]);
    await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)', [...at, principalId, role]);
}
