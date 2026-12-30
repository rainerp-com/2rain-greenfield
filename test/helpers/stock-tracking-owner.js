"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seatStaffAccount = seatStaffAccount;
exports.switchStockTracking = switchStockTracking;
const node_crypto_1 = require("node:crypto");
const contracts_js_1 = require("../../packages/domain/src/inventory/contracts.js");
const stock_tracking_switch_js_1 = require("../../packages/postgres-provider/src/stock-tracking-switch.js");
/**
 * LOT-SERIAL-2: an active staff account in a role of its own. `staff-owner`
 * is the owner seat; any other key is a colleague, here given every
 * permission the runtime knows, to show that no permission opens the switch.
 */
async function seatStaffAccount(pool, { tenantId, environmentId }, roleKey) {
    const principal = (0, node_crypto_1.randomUUID)();
    const role = (0, node_crypto_1.randomUUID)();
    const known = await pool.query('SELECT role_id FROM platform.current_policy_roles WHERE (tenant_id,environment_id,role_key)=($1,$2,$3) AND revoked_at IS NULL', [tenantId, environmentId, roleKey]);
    if (!known.rows[0])
        await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenantId, environmentId, role, roleKey]);
    const roleId = known.rows[0]?.role_id ?? role;
    await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,permission_id,resource_id
       FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id)=($1,$2)
     ON CONFLICT DO NOTHING`, [tenantId, environmentId, roleId]);
    await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)', [tenantId, environmentId, principal, roleId]);
    await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Tracking specimen','attended handoff','active')`, [tenantId, environmentId, principal, (0, node_crypto_1.randomBytes)(32)]);
    return principal;
}
/** The switch, through the runtime role exactly as the app calls it. */
async function switchStockTracking(pool, { tenantId, environmentId }, principal, company, confirmation = contracts_js_1.STOCK_TRACKING_SETTING.confirmation) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE north_star_runtime');
        await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [tenantId, environmentId, principal]);
        const at = await (0, stock_tracking_switch_js_1.enableStockTracking)(client, company, confirmation);
        await client.query('COMMIT');
        return at;
    }
    catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw error;
    }
    finally {
        client.release();
    }
}
