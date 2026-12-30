"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withStaffOwner = withStaffOwner;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const staff_decision_checks_js_1 = require("./staff-decision-checks.js");
/**
 * A seated owner (0192) who gives and takes published staff roles the way the
 * product does: a signed staff decision per person and company, applied by the
 * verifier (0118), so every membership names its company and its sealed role
 * version. Only the passkey ceremony and the account rows are fixtures.
 */
async function withStaffOwner(pool, connection, scope, work) {
    const { tenantId, environmentId } = scope;
    const owner = (0, node_crypto_1.randomUUID)();
    await pool.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [tenantId, owner, (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()]);
    return (0, staff_decision_checks_js_1.withDecisionAccount)(pool, connection, { tenantId, environmentId, principal: owner, company: null }, async (a) => {
        await pool.query(`UPDATE platform.current_policy_roles SET role_key='staff-owner'
          WHERE (tenant_id,environment_id,role_id)=(SELECT tenant_id,environment_id,role_id
            FROM platform.current_policy_memberships WHERE membership_id=$1)`, [a.membership]);
        await pool.query('SELECT north_star_internal.staff_owner_seat_sync($1,$2)', [tenantId, environmentId]);
        const account = async (name, principal = (0, node_crypto_1.randomUUID)()) => {
            await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,$4,$5,'attended handoff','active')
           ON CONFLICT (tenant_id,environment_id,principal_id) DO UPDATE SET display_name=$5`, [tenantId, environmentId, principal, (0, node_crypto_1.randomBytes)(32), name]);
            return principal;
        };
        await account('Olive Owner', owner);
        const decide = async (kind, company, targets) => {
            const selection = { kind, outcome: kind, company, targets };
            await apply(selection, await sign(selection));
        };
        const sign = async (selection) => {
            const { digest: binding } = await a.identity.review(selection, a.handle);
            return (0, staff_identity_js_1.scoped)(a.identity.pool, a.realm, async (client) => (await client.query(`SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,
                   clock_timestamp()+interval '5 minutes',$9) AS proof`, [
                tenantId,
                environmentId,
                (0, staff_protocol_js_1.digest)(a.handle),
                owner,
                selection.company,
                selection.kind,
                selection.targets,
                binding,
                selection.outcome,
            ])).rows[0].proof);
        };
        const apply = (selection, proof) => (0, staff_decisions_js_1.applyStaffDecision)(a.verifier, a.realm, {
            proof_id: proof,
            company_id: selection.company,
            decision_kind: selection.kind,
        });
        return work({
            owner,
            erpHandle: a.erpHandle,
            signedIn: { identity: a.identity, handle: a.handle, sign, apply },
            account,
            async give(person, roleLabel, company = agent_world_js_1.COMPANY) {
                const version = (await a.identity.companyRoleChoices(company, a.handle)).find(({ label }) => label === roleLabel)?.version;
                strict_1.default.ok(version, `no staff role ${roleLabel}`);
                await decide('grant', company, [person, version]);
            },
            take: (person) => decide('revoke', agent_world_js_1.COMPANY, [person]),
        });
    });
}
