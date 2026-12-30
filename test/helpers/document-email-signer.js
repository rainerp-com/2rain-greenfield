"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.openSigner = openSigner;
/**
 * SEND-MAIL-1: a signed-in person who reviews and signs an approved email on
 * the identity side, over its own logins, as connection-core.test.ts signs a
 * connection. The passkey ceremony itself is proven by the staff-* tests; here
 * the proof is issued on the reviewed digest and consumed by the verifier.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const digest = (value) => (0, node_crypto_1.createHash)('sha256').update(value).digest();
const KIND = 'documentEmail';
async function openSigner(connection, admin, [tenantId, environmentId, principal]) {
    const realm = {
        tenantId: tenantId,
        environmentId: environmentId,
        identityOrigin: 'https://localhost:6100',
        erpOrigin: 'https://erp.localhost:6101',
        rpId: 'localhost',
    };
    const handle = (0, node_crypto_1.randomBytes)(32).toString('base64url');
    await admin.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Signer','attended','active') ON CONFLICT DO NOTHING`, [tenantId, environmentId, principal, (0, node_crypto_1.randomBytes)(32)]);
    await admin.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [
        tenantId,
        environmentId,
        principal,
        digest(handle),
        (0, node_crypto_1.randomBytes)(32),
        (0, node_crypto_1.randomBytes)(32),
    ]);
    const login = (user) => {
        const pool = new pg_1.default.Pool({ ...connection, user, max: 2 });
        pool.on('error', () => undefined);
        return pool;
    };
    const identityPool = login('north_star_identity');
    const verifier = login('north_star_activation_verifier');
    const identity = new staff_identity_js_1.StaffIdentity(identityPool, realm, (0, node_crypto_1.randomBytes)(32));
    const review = (company, id) => identity.review({ kind: KIND, company, targets: [id] }, handle);
    return {
        async kinds() {
            return (await identity.decisionKinds()).map(({ kind }) => kind);
        },
        /** What the person reads before the passkey. */
        async review(company, id) {
            const { terms } = await review(company, id);
            return terms.targets[0];
        },
        async sign(company, id) {
            const reviewed = await review(company, id);
            const client = await identityPool.connect();
            let proof;
            try {
                await client.query('BEGIN');
                await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [tenantId, environmentId]);
                proof = (await client.query("SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes') AS id", [
                    tenantId,
                    environmentId,
                    digest(handle),
                    principal,
                    company,
                    KIND,
                    [id],
                    reviewed.digest,
                ])).rows[0].id;
                await client.query('COMMIT');
            }
            catch (error) {
                await client.query('ROLLBACK');
                throw error;
            }
            finally {
                client.release();
            }
            await (0, staff_decisions_js_1.applyStaffDecision)(verifier, realm, {
                proof_id: proof,
                decision_kind: KIND,
                company_id: company,
            });
        },
        async close() {
            await Promise.all([identityPool.end(), verifier.end()]);
        },
    };
}
