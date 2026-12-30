"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.personContext = void 0;
exports.signedIn = signedIn;
exports.giveRole = giveRole;
exports.decisionDesk = decisionDesk;
exports.leaseOccurrence = leaseOccurrence;
/**
 * SCHED-3A test parts: a seated owner with a signed-in session (only the passkey
 * ceremony is a fixture, as in staff-decision-checks), the signature that makes a
 * standing authority live, and one leased occurrence of a saved schedule.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const schedules_js_1 = require("../../packages/postgres-provider/src/schedules.js");
const standing_authority_js_1 = require("../../packages/postgres-provider/src/standing-authority.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const personContext = (scope, principalId) => new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
    ...scope,
    principalId,
})).enter({});
exports.personContext = personContext;
/** An active account and session; `seat` also gives the tenant-wide owner's seat. */
async function signedIn(admin, scope, seat = true, principalId = (0, node_crypto_1.randomUUID)()) {
    const handle = (0, staff_protocol_js_1.secret)();
    const { tenantId, environmentId } = scope;
    await admin.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
     VALUES($1,$2,$3,$4,'Owner','attended','active') ON CONFLICT DO NOTHING`, [tenantId, environmentId, principalId, (0, node_crypto_1.randomBytes)(32)]);
    await admin.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
     VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [
        tenantId,
        environmentId,
        principalId,
        (0, staff_protocol_js_1.digest)(handle),
        (0, staff_protocol_js_1.digest)((0, staff_protocol_js_1.secret)()),
        (0, node_crypto_1.randomBytes)(32),
    ]);
    if (seat) {
        await admin.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key)
       SELECT $1,$2,gen_random_uuid(),'staff-owner' WHERE NOT EXISTS (SELECT FROM platform.current_policy_roles
         WHERE (tenant_id,environment_id,role_key)=($1,$2,'staff-owner'))`, [tenantId, environmentId]);
        await giveRole(admin, scope, principalId, 'staff-owner', null);
    }
    return {
        principalId,
        handle,
        context: await (0, exports.personContext)(scope, principalId),
    };
}
async function giveRole(admin, scope, principalId, roleKey, company) {
    await admin.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
     SELECT $1,$2,gen_random_uuid(),$3,role_id,$5 FROM platform.current_policy_roles
      WHERE (tenant_id,environment_id,role_key)=($1,$2,$4)`, [scope.tenantId, scope.environmentId, principalId, roleKey, company]);
}
/** The product's own decision route on the identity and verifier logins. */
function decisionDesk(connection, scope) {
    const identityPool = new pg_1.default.Pool({
        ...connection,
        user: 'north_star_identity',
    });
    const verifier = new pg_1.default.Pool({
        ...connection,
        user: 'north_star_activation_verifier',
    });
    const realm = {
        ...scope,
        identityOrigin: 'https://localhost:6100',
        erpOrigin: 'https://erp.localhost:6101',
        rpId: 'localhost',
    };
    const identity = new staff_identity_js_1.StaffIdentity(identityPool, realm, (0, node_crypto_1.randomBytes)(32));
    const review = (owner, company, authority) => identity.review({
        kind: standing_authority_js_1.STANDING_AUTHORITY_DECISION,
        outcome: 'grant',
        company,
        targets: [authority],
    }, owner.handle);
    const issue = async (owner, company, authority) => {
        const reviewed = await review(owner, company, authority);
        return (0, staff_identity_js_1.scoped)(identityPool, realm, async (client) => (await client.query(`SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,clock_timestamp()+interval '5 minutes','grant') AS id`, [
            scope.tenantId,
            scope.environmentId,
            (0, staff_protocol_js_1.digest)(owner.handle),
            owner.principalId,
            company,
            standing_authority_js_1.STANDING_AUTHORITY_DECISION,
            [authority],
            reviewed.digest,
        ])).rows[0].id);
    };
    const apply = (proof, company) => (0, staff_decisions_js_1.applyStaffDecision)(verifier, realm, {
        proof_id: proof,
        company_id: company,
        decision_kind: standing_authority_js_1.STANDING_AUTHORITY_DECISION,
    });
    return {
        identity,
        review,
        issue,
        apply,
        sign: async (owner, company, authority) => {
            await apply(await issue(owner, company, authority), company);
        },
        close: () => Promise.all([identityPool.end(), verifier.end()]),
    };
}
/** Makes the schedule due now and leases its occurrence, as the worker does. */
async function leaseOccurrence(admin, worker, scope, scheduleId, 
/** Days after today, so that each lease of one schedule has its own date. */
day = 0) {
    const dateOf = (offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    await admin.query(`UPDATE platform.schedules SET next_key=$2::date, next_due_at=clock_timestamp()-interval '1 minute',
            armed_at=clock_timestamp()-interval '1 day' WHERE schedule_id=$1`, [scheduleId, dateOf(day)]);
    const claimed = await (0, schedules_js_1.postgresScheduleWorkPort)(worker).claim(scope, null, () => ({
        next: {
            key: dateOf(day + 1),
            dueAt: new Date(Date.now() + 86_400_000),
        },
    }));
    const occurrence = claimed.find((row) => row.scheduleId === scheduleId);
    if (!occurrence?.leaseToken)
        throw new Error('nothing was leased');
    return occurrence;
}
