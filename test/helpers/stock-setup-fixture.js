"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOCK_SETUP_APP_GRANT = exports.STOCK_SETUP_GRANT = void 0;
exports.nameStockSetupForDemoManager = nameStockSetupForDemoManager;
exports.grantStockSetupForTest = grantStockSetupForTest;
exports.storedStockSetup = storedStockSetup;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
exports.STOCK_SETUP_GRANT = [
    'northstar.ledger:permission.stock_setup',
    'northstar.ledger:capability.books',
];
/** The app permission the released "Set up stock accounting" task needs. */
exports.STOCK_SETUP_APP_GRANT = [
    'northstar.app:permission.bookkeeping_stock_setup',
    'northstar.app:entity.legal_entity',
];
/**
 * TEST FIXTURE ONLY, LOCAL DEMO. Owner ruling 2026-12-18: no role receives
 * stock setup implicitly, so neither local-demo role holds it (the demo
 * manager stands in for the owner but has no owner seat). This names both
 * the app permission and the ledger's `stock_setup` on one fixture role for
 * `principal` (tenant-wide), as a published role naming them would.
 */
async function nameStockSetupForDemoManager(pool, realm, principal) {
    const { tenantId, environmentId } = realm;
    const role = (0, node_crypto_1.randomUUID)();
    await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [
        tenantId,
        environmentId,
        role,
        'test-names-stock-setup-' + role.slice(0, 8),
    ]);
    for (const grant of [exports.STOCK_SETUP_APP_GRANT, exports.STOCK_SETUP_GRANT])
        await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [tenantId, environmentId, role, ...grant]);
    await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES ($1,$2,gen_random_uuid(),$3,$4)', [tenantId, environmentId, principal, role]);
}
/**
 * TEST FIXTURE ONLY (STOCK-ACCOUNT-SETUP-1). Grants the ledger's
 * `stock_setup` permission to `principal` for `company` through one fixture
 * role and one company-scoped membership. Used only by the local-demo
 * scope tests (another company, a revoked membership, an AI employee); a
 * signed-in staff owner holds it through the install seat (OWNER-SEAT-1).
 * Nothing else is granted and no approval is simulated. `revoke` ends the
 * membership.
 */
async function grantStockSetupForTest(pool, realm, principal, company) {
    const { tenantId, environmentId } = realm;
    const role = (0, node_crypto_1.randomUUID)();
    await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)', [tenantId, environmentId, role, 'test-stock-setup-' + role.slice(0, 8)]);
    await pool.query('INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)', [tenantId, environmentId, role, ...exports.STOCK_SETUP_GRANT]);
    await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)', [tenantId, environmentId, principal, role, company]);
    return {
        role,
        async revoke() {
            const revoked = await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
          WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`, [tenantId, environmentId, principal, role]);
            strict_1.default.equal(revoked.rowCount, 1, 'the fixture membership was not live');
        },
    };
}
/** The company's stored stock setup rows, read as the owner connection. */
async function storedStockSetup(pool, realm, company) {
    const keys = [realm.tenantId, realm.environmentId, company];
    const enrolment = await pool.query(`SELECT asset_account::text AS asset, clearing_account::text AS clearing
       FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, keys);
    const cost = await pool.query(`SELECT cost_account::text AS cost FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, keys);
    // `carried`: the release the go-live switch continued the row from; null
    // when a person's setup wrote it (STOCK-BOOKS-CARRY-2).
    const routes = await pool.query(`SELECT release_id::text AS release, operation_id AS operation, carried_from::text AS carried FROM platform.stock_document_routes
      WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) ORDER BY release_id, operation_id`, keys);
    return {
        enrolment: enrolment.rows[0] ?? null,
        cost: cost.rows[0]?.cost ?? null,
        routes: routes.rows,
    };
}
