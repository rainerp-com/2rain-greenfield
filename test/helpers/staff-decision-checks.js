"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.provisionDecisionMembership = provisionDecisionMembership;
exports.withDecisionAccount = withDecisionAccount;
exports.issueReviewed = issueReviewed;
exports.passkeyCeremony = passkeyCeremony;
exports.checkReleaseDecisions = checkReleaseDecisions;
exports.checkRetryDecision = checkRetryDecision;
exports.approveSubmittedField = approveSubmittedField;
exports.applyCustomizationProofs = applyCustomizationProofs;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const promises_1 = require("node:fs/promises");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const release_approval_service_js_1 = require("../../packages/postgres-provider/src/release-approval-service.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const write_fence_race_js_1 = require("./write-fence-race.js");
async function provisionDecisionMembership(admin, f) {
    const role = (0, node_crypto_1.randomUUID)(), membership = (0, node_crypto_1.randomUUID)();
    await admin.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [f.tenantId, f.environmentId, role, 'decision-' + role]);
    await admin.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,$3,$4,$5,$6)', [f.tenantId, f.environmentId, membership, f.principal, role, f.company]);
    return membership;
}
// Use the actual identity, verifier, runtime and worker logins. The issuer's
// database boundary is tested separately from Chromium's WebAuthn ceremony.
async function withDecisionAccount(admin, connection, f, work, configuredRealm) {
    const realm = configuredRealm ?? {
        tenantId: f.tenantId,
        environmentId: f.environmentId,
        identityOrigin: 'https://localhost:6100',
        erpOrigin: 'https://erp.localhost:6101',
        rpId: 'localhost',
    };
    const handle = (0, staff_protocol_js_1.secret)(), erpHandle = (0, staff_protocol_js_1.secret)();
    await admin.query("INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Approver','attended','active')", [f.tenantId, f.environmentId, f.principal, (0, node_crypto_1.randomBytes)(32)]);
    const membership = await provisionDecisionMembership(admin, f);
    await admin.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
    VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [
        f.tenantId,
        f.environmentId,
        f.principal,
        (0, staff_protocol_js_1.digest)(handle),
        (0, staff_protocol_js_1.digest)(erpHandle),
        (0, node_crypto_1.randomBytes)(32),
    ]);
    const identityPool = new pg_1.default.Pool({
        ...connection,
        user: 'north_star_identity',
    }), verifier = new pg_1.default.Pool({
        ...connection,
        user: 'north_star_activation_verifier',
    });
    try {
        return await work({
            realm,
            identity: new staff_identity_js_1.StaffIdentity(identityPool, realm, (0, node_crypto_1.randomBytes)(32)),
            handle,
            erpHandle,
            verifier,
            membership,
        });
    }
    finally {
        await Promise.all([identityPool.end(), verifier.end()]);
    }
}
async function issueReviewed(a, f, kind, target, reviewed) {
    const binding = reviewed ??
        (await a.identity.review({ kind, company: f.company, targets: [target] }, a.handle)).digest;
    return (0, staff_identity_js_1.scoped)(a.identity.pool, a.realm, async (client) => (await client.query(`SELECT platform.staff_issue_decision($1,$2,$3,$4,$5,$6,$7,$8,
        clock_timestamp()+interval '5 minutes') AS id`, [
        f.tenantId,
        f.environmentId,
        (0, staff_protocol_js_1.digest)(a.handle),
        f.principal,
        f.company,
        kind,
        [target],
        binding,
    ])).rows[0].id);
}
async function consume(client, f, kind, proof) {
    return client.query('SELECT platform.staff_consume_decision($1,$2,$3,$4,$5,$6) AS facts', [f.tenantId, f.environmentId, f.company, kind, proof, (0, node_crypto_1.randomUUID)()]);
}
/**
 * A signed WebAuthn assertion for one reviewed decision, begun and ready: the
 * returned call completes it through the real `StaffIdentity.finish`.
 */
async function passkeyCeremony(admin, a, f, choice, binding) {
    const key = (0, node_crypto_1.generateKeyPairSync)('ec', { namedCurve: 'P-256' });
    const point = key.publicKey.export({ format: 'jwk' });
    // COSE EC2, ES256, P-256, followed by the two 32-byte coordinates.
    const cose = Buffer.concat([
        Buffer.from('a5010203262001215820', 'hex'),
        Buffer.from(point.x, 'base64url'),
        Buffer.from('225820', 'hex'),
        Buffer.from(point.y, 'base64url'),
    ]);
    const credential = (0, staff_protocol_js_1.secret)();
    const account = await admin.query('SELECT user_handle FROM platform.staff_accounts WHERE principal_id=$1', [f.principal]);
    await admin.query(`INSERT INTO platform.staff_credentials(tenant_id,environment_id,principal_id,method,credential_id,public_key,sign_count,backup_eligible,backed_up,transports)
    VALUES($1,$2,$3,'webauthn',$4,$5,0,false,false,'{}')`, [f.tenantId, f.environmentId, f.principal, credential, cose]);
    const flow = (0, staff_protocol_js_1.secret)();
    const options = await a.identity.begin(flow, { ...choice, action: 'decision', reviewed: binding }, a.handle);
    const clientData = Buffer.from(JSON.stringify({
        type: 'webauthn.get',
        origin: a.realm.identityOrigin,
        challenge: options.challenge,
    }));
    const authenticator = Buffer.concat([
        (0, staff_protocol_js_1.digest)(a.realm.rpId),
        Buffer.from([5, 0, 0, 0, 1]),
    ]);
    const reply = {
        id: credential,
        rawId: credential,
        type: 'public-key',
        clientExtensionResults: {},
        response: {
            clientDataJSON: clientData.toString('base64url'),
            authenticatorData: authenticator.toString('base64url'),
            userHandle: account.rows[0].user_handle.toString('base64url'),
            signature: (0, node_crypto_1.sign)('sha256', Buffer.concat([authenticator, (0, staff_protocol_js_1.digest)(clientData.toString())]), key.privateKey).toString('base64url'),
        },
    };
    return () => a.identity.finish(flow, reply, a.handle);
}
async function exerciseProof(admin, a, f, kind, target) {
    const choice = { kind, company: f.company, targets: [target] };
    strict_1.default.ok((await a.identity.choices(a.handle)).some((row) => row.target === target && row.kind === kind && row.company === f.company));
    const review = () => a.identity.review(choice, a.handle);
    const { terms, digest: binding } = await review();
    strict_1.default.equal(terms.company, f.company);
    await strict_1.default.rejects(issueReviewed(a, f, kind, target, '00'.repeat(32)), /reviewed decision changed/);
    const finish = await passkeyCeremony(admin, a, f, choice, binding);
    const confirmed = await finish();
    strict_1.default.ok('proof' in confirmed && confirmed.proof);
    const proof = confirmed.proof;
    const pending = {
        decision_kind: kind,
        proof_id: proof,
        company_id: f.company,
    };
    const apply = () => (0, staff_decisions_js_1.applyStaffDecision)(a.verifier, a.realm, pending);
    await strict_1.default.rejects((0, staff_decisions_js_1.applyStaffDecision)(a.verifier, a.realm, {
        ...pending,
        company_id: (0, node_crypto_1.randomUUID)(),
    }), /decision proof scope changed/);
    for (const realm of [
        { ...a.realm, tenantId: (0, node_crypto_1.randomUUID)() },
        { ...a.realm, environmentId: (0, node_crypto_1.randomUUID)() },
    ]) {
        await strict_1.default.rejects((0, staff_decisions_js_1.applyStaffDecision)(a.verifier, realm, pending), /decision proof scope changed/);
    }
    const eligibility = (live) => admin.query('UPDATE platform.current_policy_memberships SET revoked_at=CASE WHEN $2 THEN NULL ELSE now() END WHERE membership_id=$1', [a.membership, live]);
    await eligibility(false);
    try {
        await strict_1.default.rejects(apply(), /decision authority refused/);
    }
    finally {
        await eligibility(true);
    }
    strict_1.default.equal((await admin.query('SELECT FROM platform.staff_decision_receipts WHERE proof_id=$1', [proof])).rowCount, 0);
    const [attempts, repeatedAttempts] = await Promise.all([apply(), apply()]);
    strict_1.default.deepEqual(repeatedAttempts, attempts);
    const receipt = (await a.identity.receipt(proof, a.handle));
    const replay = await (0, staff_identity_js_1.scoped)(a.verifier, a.realm, (client) => consume(client, f, kind, proof));
    strict_1.default.deepEqual(replay.rows[0]?.facts, {
        receipt: {
            reference: proof,
            request: receipt.request,
            decidedAt: receipt.decidedAt,
            attempts,
        },
    });
    strict_1.default.deepEqual(receipt.attempts, attempts);
    strict_1.default.ok(receipt.decidedAt);
    const audit = await admin.query(`SELECT p.principal_id,p.method,p.assurance,p.actor_type,p.company_id,p.decision_kind,p.terms,
      d.decided_at>=p.authenticated_at AS ordered FROM platform.staff_decision_proofs p JOIN platform.staff_decision_receipts d USING(proof_id) WHERE p.proof_id=$1`, [proof]);
    strict_1.default.deepEqual(audit.rows, [
        {
            principal_id: f.principal,
            method: 'webauthn',
            assurance: 'user-verified-passkey',
            actor_type: 'staff',
            company_id: f.company,
            decision_kind: kind,
            terms,
            ordered: true,
        },
    ]);
    return { attempts, proof };
}
async function checkReleaseDecisions(test, admin, connection, f, prepare, binding, source, candidate, customization) {
    const prep = await prepare();
    const otherPrep = await prepare();
    // WRITE-FENCE-1 fix round F1: the target of a passkey decision raced
    // against a forward staff activation by the same approver.
    const racePrep = await prepare();
    const text = 'Install the reviewed package revision.';
    const unfaithfulPrep = await prepare({
        ...binding,
        renderedText: text,
        renderedDigest: (0, render_js_1.renderedDiffDigest)(text),
    });
    await admin.query("SELECT platform.claim_staff_store_mode('pilot')");
    await admin.query("INSERT INTO platform.staff_relying_parties VALUES($1,$2,'localhost','https://localhost:6100','https://erp.localhost:6101')", [f.tenantId, f.environmentId]);
    await test.test('production Customize drafts use the authenticated pilot proposal writer', () => checkStaffCustomizationWriter(admin, connection, f, customization, {
        kind: 'addRecordType',
        label: 'Service tool',
        fields: [{ label: 'Name', type: 'text' }],
    }));
    for (const role of ['north_star_runtime', 'north_star_workflow_worker']) {
        const pool = new pg_1.default.Pool({ ...connection, user: role });
        try {
            for (const tbl of [
                'release_approvals',
                'release_activation_verification_receipts',
                'release_activation_swap_receipts',
                'staff_decision_proofs',
                'staff_decision_receipts',
            ]) {
                strict_1.default.equal((await pool.query("SELECT has_table_privilege(current_user,$1,'INSERT') AS allowed", ['platform.' + tbl])).rows[0].allowed, false, tbl);
            }
            strict_1.default.equal((await pool.query("SELECT has_table_privilege(current_user,'platform.active_release_pointers','UPDATE') AS allowed")).rows[0].allowed, false);
        }
        finally {
            await pool.end();
        }
    }
    await withDecisionAccount(admin, connection, f, async (a) => {
        await test.test('company-scoped membership cannot approve an environment release', async () => {
            await admin.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE membership_id=$1', [a.membership, (0, node_crypto_1.randomUUID)()]);
            try {
                await strict_1.default.rejects(a.identity.review({ kind: 'release', targets: [prep], company: null }, a.handle), /decision authority refused/);
            }
            finally {
                await admin.query('UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE membership_id=$1', [a.membership]);
            }
        });
        const actor = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
            tenantId: f.tenantId,
            environmentId: f.environmentId,
            principalId: f.principal,
        })).enter({});
        const approval = (client, preparationId, proof) => new release_approval_service_js_1.PostgresReleaseApprovalService(a.verifier).createApprovalOnClient(client, actor, {
            approvalId: (0, node_crypto_1.randomUUID)(),
            activationAttemptId: (0, node_crypto_1.randomUUID)(),
            approvingHumanId: f.principal,
            issuingActorId: f.principal,
            initiatingHumanId: maker,
            sourceDecisionId: proof ?? (0, node_crypto_1.randomUUID)(),
            ...(proof ? { staffProofId: proof } : {}),
            preparationId,
            targetReleaseId: candidate,
        });
        const { rows: [candidateRow], } = await admin.query('SELECT created_by FROM platform.tenant_releases WHERE release_id=$1', [candidate]);
        strict_1.default.ok(candidateRow);
        const maker = candidateRow.created_by;
        const asVerifier = (work) => (0, request_context_js_1.withActivationVerifierTransaction)(a.verifier, actor, work);
        await test.test('approval binding refuses a missing proof', async () => {
            await strict_1.default.rejects(asVerifier((client) => approval(client, prep)), { code: 'P0002' });
        });
        await test.test('approval binding refuses a receipt from a prior transaction', async () => {
            const earlier = await issueReviewed(a, f, 'release', prep);
            await asVerifier((client) => consume(client, f, 'release', earlier));
            await strict_1.default.rejects(asVerifier((client) => approval(client, prep, earlier)), { code: 'P0002' });
        });
        await test.test('approval binding refuses a proof for another preparation', async () => {
            const different = await issueReviewed(a, f, 'release', otherPrep);
            await strict_1.default.rejects(asVerifier(async (client) => {
                await consume(client, f, 'release', different);
                await approval(client, prep, different);
            }), { code: 'P0002' });
        });
        await test.test('verifier refuses reviewed text that differs from the release diff', async () => {
            const misleading = await issueReviewed(a, f, 'release', unfaithfulPrep);
            await strict_1.default.rejects((0, staff_decisions_js_1.applyStaffDecision)(a.verifier, a.realm, {
                proof_id: misleading,
                decision_kind: 'release',
                company_id: null,
            }), { code: 'REVIEWED_DIFF_MISMATCH' });
            const receipt = await admin.query('SELECT FROM platform.staff_decision_receipts WHERE proof_id=$1', [misleading]);
            strict_1.default.equal(receipt.rowCount, 0);
        });
        const pending = await issueReviewed(a, f, 'release', prep);
        for (const [name, change, message] of [
            [
                'proof refuses a source release restored at a new fence',
                async (client) => {
                    for (const releaseId of [candidate, source]) {
                        await client.query(`UPDATE platform.active_release_pointers SET release_id=$3, fence=fence+1
              WHERE (tenant_id,environment_id)=($1,$2)`, [f.tenantId, f.environmentId, releaseId]);
                    }
                },
                /decision target unavailable/,
            ],
            [
                'proof expires while its session remains live',
                async (client) => {
                    const { rows: [row], } = await client.query(`SELECT extract(epoch FROM expires_at + interval '1 second') AS expired_epoch FROM platform.staff_decision_proofs WHERE proof_id=$1`, [pending]);
                    const epoch = Number(row?.expired_epoch);
                    strict_1.default.ok(Number.isFinite(epoch));
                    // Inject the clock in this transaction only, past proof expiry and within the session idle window.
                    await client.query(`CREATE OR REPLACE FUNCTION platform.staff_observed_time() RETURNS timestamptz
          LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
            SELECT to_timestamp(${epoch})
          $$`);
                },
                /decision proof expired/,
            ],
            [
                'proof refuses a revoked session',
                async (client) => {
                    await client.query('UPDATE platform.staff_sessions SET revoked_at=now() WHERE identity_digest=$1', [(0, staff_protocol_js_1.digest)(a.handle)]);
                },
                /decision session unavailable/,
            ],
        ]) {
            await test.test(name, async () => {
                const client = await admin.connect();
                try {
                    await client.query('BEGIN');
                    await change(client);
                    await client.query('SET LOCAL ROLE north_star_activation_verifier');
                    await client.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [f.tenantId, f.environmentId]);
                    await strict_1.default.rejects(consume(client, f, 'release', pending), message);
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            });
        }
        const release = await exerciseProof(admin, a, f, 'release', prep);
        strict_1.default.equal(release.attempts.length, 1);
        const patch = async (label) => {
            const author = (0, node_crypto_1.randomUUID)();
            await withDecisionAccount(admin, connection, { ...f, principal: author }, async (maker) => {
                const profile = (await admin.query(`SELECT jsonb_build_object('patch_version','northstar.customization-patch/v1','patch_kind','addField',
          'payload',$3::bytea,'payload_digest',encode(sha256($3),'hex'),'channel','visualBuilder','authored_by',$4::uuid,
          'base_package_id','example','base_package_version','1.0.0','base_revision_id',s.app_package_revision_id,'base_release_root',s.content_hash,
          'parent_revision_id',s.app_package_revision_id,'resulting_revision_id',r.app_package_revision_id,'resulting_release_id',r.release_id,
          'language_version','v1','normalization_profile_version','v1') AS proposal FROM platform.tenant_releases s
          JOIN platform.tenant_releases r ON r.release_id=$2 WHERE s.release_id=$1`, [
                    source,
                    candidate,
                    Buffer.from(JSON.stringify({ kind: 'addField', label })),
                    f.principal,
                ])).rows[0].proposal;
                const runtime = new pg_1.default.Pool({
                    ...connection,
                    user: 'north_star_runtime',
                });
                try {
                    const authorContext = await (0, request_context_js_1.staffRequestEntry)(runtime, () => ({
                        tenantId: f.tenantId,
                        environmentId: f.environmentId,
                        digest: (0, staff_protocol_js_1.digest)(maker.erpHandle),
                        foreground: false,
                    })).enter({});
                    const submit = () => (0, request_context_js_1.withTrustedRequestTransaction)(runtime, authorContext, (client) => (0, request_context_js_1.recordStaffCustomizationProposal)(client, authorContext, profile));
                    await strict_1.default.rejects(submit(), /customization author grant required/);
                    await admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
            SELECT tenant_id,environment_id,role_id,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application'
            FROM platform.current_policy_memberships WHERE membership_id=$1`, [maker.membership]);
                    const patchId = await submit();
                    strict_1.default.ok(patchId);
                    strict_1.default.equal((await admin.query('SELECT authored_by FROM platform.customization_patches WHERE patch_id=$1', [patchId])).rows[0]?.authored_by, author);
                }
                finally {
                    await runtime.end();
                }
            });
        };
        await patch('Reference');
        const selection = { kind: 'customize', company: null, targets: [prep] };
        const review = await a.identity.review(selection, a.handle);
        const stale = await (0, staff_identity_js_1.scoped)(a.identity.pool, a.realm, async (c) => (await c.query("SELECT platform.staff_issue_decision($1,$2,$3,$4,NULL,'customize',$5,$6,clock_timestamp()+interval '5 minutes') AS id", [
            f.tenantId,
            f.environmentId,
            (0, staff_protocol_js_1.digest)(a.handle),
            f.principal,
            [prep],
            review.digest,
        ])).rows[0].id);
        await patch('Delivery note');
        await strict_1.default.rejects((0, staff_decisions_js_1.applyStaffDecision)(a.verifier, a.realm, {
            proof_id: stale,
            decision_kind: 'customize',
            company_id: null,
        }), /reviewed decision changed/);
        const custom = await exerciseProof(admin, a, f, 'customize', prep);
        strict_1.default.equal(custom.attempts.length, 1);
        await admin.query('UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE membership_id=$1', [a.membership]);
        const refused = await (0, staff_decisions_js_1.runDecisionVerifier)(a.verifier, a.realm, release.attempts[0]);
        strict_1.default.equal(refused[0]?.status, 'NO_SWAP_TERMINAL');
        strict_1.default.equal((await admin.query('SELECT outcome_code FROM platform.release_activation_attempt_outcomes WHERE activation_attempt_id=$1', [release.attempts[0]])).rows[0]?.outcome_code, 'APPROVER_REVOCATION');
        await admin.query('UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE membership_id=$1', [a.membership]);
        // WRITE-FENCE-1 fix round F1 (one lock order: identity/account before
        // the pointer). A passkey decision holds the approver's account FOR
        // UPDATE and then takes the pointer FOR SHARE; the forward activation by
        // the same approver must take that account before its pointer FOR
        // UPDATE, or the two deadlock. A blocker holds the approver's session row
        // so the decision pauses holding the account; the activation then starts.
        const raceChoice = {
            // The candidate carries Customize patches by now.
            kind: 'customize',
            company: f.company,
            targets: [racePrep],
        };
        const finishRace = await passkeyCeremony(admin, a, f, raceChoice, (await a.identity.review(raceChoice, a.handle)).digest);
        let results = [];
        await (0, write_fence_race_js_1.holding)(admin, (blocker) => blocker.query('SELECT 1 FROM platform.staff_sessions WHERE identity_digest=$1 FOR UPDATE', [(0, staff_protocol_js_1.digest)(a.handle)]), async (release) => {
            const decision = (0, write_fence_race_js_1.settle)(finishRace());
            strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(admin, 1, decision), 'the passkey decision did not pause at its session row');
            const activation = (0, write_fence_race_js_1.settle)((0, staff_decisions_js_1.runDecisionVerifier)(a.verifier, a.realm, custom.attempts[0]));
            strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(admin, 2, activation), 'the forward activation did not wait on the approver account');
            await release();
            const [decided, activated] = await Promise.all([decision, activation]);
            strict_1.default.ok(decided.ok && 'proof' in decided.value && decided.value.proof, `the passkey decision deadlocked with the activation: ${String((0, write_fence_race_js_1.codeOf)(decided))} ${String(decided.ok ? '' : decided.error.message)}`);
            strict_1.default.ok(activated.ok, `the forward activation failed: ${String((0, write_fence_race_js_1.codeOf)(activated))}`);
            results = activated.value;
        });
        strict_1.default.equal(results[0]?.status, 'SWAPPED_VERIFIED', `the forward activation deadlocked with the passkey decision: ${JSON.stringify(results)}`);
        strict_1.default.equal((await admin.query(`SELECT v.verifier_login FROM platform.release_activation_verification_receipts v JOIN platform.release_approvals a
      USING(tenant_id,environment_id,activation_attempt_id) WHERE a.staff_proof_id=$1 AND v.status='SWAPPED_VERIFIED'`, [custom.proof])).rows[0]?.verifier_login, 'north_star_activation_verifier');
    });
}
async function checkRetryDecision(test, admin, connection, f, run, company) {
    const outsider = (0, node_crypto_1.randomUUID)();
    await admin.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [f.tenantId, outsider, f.principal, (0, node_crypto_1.randomUUID)()]);
    // The surrounding workflow test uses demo approvals. Commit the mode claim so
    // the actual runtime, identity and verifier connections all see pilot.
    await admin.query(`DO $$ BEGIN
    TRUNCATE north_star_internal.staff_store_mode;
    PERFORM platform.claim_staff_store_mode('pilot');
  END $$`);
    try {
        await withDecisionAccount(admin, connection, { ...f, principal: outsider, company }, async (account) => {
            const selection = { kind: 'retry', targets: [run], company: f.company };
            await test.test('company membership refuses the correctly scoped Retry in another company', async () => {
                await strict_1.default.rejects(account.identity.review(selection, account.handle), /decision authority refused/);
            });
            await test.test('Retry terms refuse a run whose recorded company differs', async () => {
                await strict_1.default.rejects(account.identity.review({ ...selection, company }, account.handle), /decision target unavailable/);
            });
        });
        await withDecisionAccount(admin, connection, f, async (account) => {
            const runtime = new pg_1.default.Pool({
                ...connection,
                user: 'north_star_runtime',
            });
            const { rows: [pin], } = await admin.query(`SELECT r.execution_fence AS previous, p.fence,
                (SELECT count(*)::int FROM platform.workflow_journal j
                 WHERE j.run_id=r.run_id AND j.kind IN ('REQUEST','RESULT')) AS count
           FROM platform.workflow_runs r JOIN platform.active_release_pointers p USING (tenant_id,environment_id,pointer_id)
          WHERE r.run_id=$1`, [run]);
            await test.test('pilot Retry evidence requires a current proof', async () => {
                try {
                    await strict_1.default.rejects((0, staff_identity_js_1.scoped)(runtime, account.realm, async (client) => {
                        await client.query("SELECT set_config('north_star.principal_id',$1,true),set_config('north_star.request_id',$2,true)", [f.principal, (0, node_crypto_1.randomUUID)()]);
                        await client.query("SELECT platform.workflow_apply_remedy($1,$2,$3,'retry',$4)", [run, pin.previous, pin.fence, pin.count]);
                        throw new Error('proofless workflow Retry returned');
                    }), /workflow Retry requires its current staff decision/);
                }
                finally {
                    await runtime.end();
                }
            });
            await test.test('pilot run guard independently refuses a proofless advance', async () => {
                const direct = await admin.connect();
                try {
                    await direct.query('BEGIN');
                    await strict_1.default.rejects(direct.query(`UPDATE platform.workflow_runs SET status='RUNNABLE', reason=NULL, execution_fence=$2
              WHERE run_id=$1`, [run, pin.fence]), /workflow run advance requires its current staff Retry decision/);
                }
                finally {
                    await direct.query('ROLLBACK');
                    direct.release();
                }
            });
            const result = await exerciseProof(admin, account, f, 'retry', run);
            strict_1.default.deepEqual(result.attempts, []);
            const records = await (0, staff_identity_js_1.scoped)(account.verifier, account.realm, async (client) => (await client.query('SELECT * FROM platform.staff_retry_decision_record($1,$2,$3)', [f.tenantId, f.environmentId, result.proof])).rows);
            strict_1.default.equal(records.length, 1);
            strict_1.default.equal(records[0]?.run_id, run);
            strict_1.default.equal(records[0]?.decided_by, f.principal);
            strict_1.default.equal(records[0]?.company_id, f.company);
            strict_1.default.equal(records[0]?.proof_id, result.proof);
            strict_1.default.ok(BigInt(records[0].fence) > BigInt(records[0].previous_fence));
            const state = await admin.query(`SELECT r.status, r.execution_fence = d.fence AS restored,
              d.staff_proof_id = receipt.proof_id AND d.decided_by = $2 AND
              d.request_id = receipt.request_id AND d.decided_at = receipt.decided_at AS bound
         FROM platform.workflow_runs r JOIN platform.workflow_retry_decisions d USING (tenant_id,environment_id,run_id)
         JOIN platform.staff_decision_receipts receipt ON receipt.proof_id=d.staff_proof_id
        WHERE r.run_id=$1 AND receipt.proof_id=$3`, [run, f.principal, result.proof]);
            strict_1.default.deepEqual(state.rows, [
                { status: 'RUNNABLE', restored: true, bound: true },
            ]);
        });
    }
    finally {
        const rows = await (0, promises_1.readFile)('test/postgres/application-grants-by-mode.tsv', 'utf8');
        const statements = rows
            .trimEnd()
            .split('\n')
            .slice(1)
            .flatMap((line) => {
            const [mode, action, role, relation, permission, columns] = line.split('\t');
            if (mode !== 'pilot')
                return [];
            const privilege = columns === '*' ? permission : `${permission} (${columns})`;
            return action === 'remove'
                ? [`GRANT ${privilege} ON ${relation} TO ${role}`]
                : [`REVOKE ${privilege} ON ${relation} FROM ${role}`];
        });
        await admin.query(`DO $$ BEGIN
      ${statements.join(';\n')};
      GRANT EXECUTE ON FUNCTION platform.workflow_decide_approval(uuid,integer,bigint,text,text) TO north_star_runtime;
      TRUNCATE north_star_internal.staff_store_mode;
      PERFORM platform.claim_staff_store_mode('demo');
    END $$`);
    }
}
async function checkStaffCustomizationWriter(admin, connection, scope, service, patch) {
    const f = { ...scope, principal: (0, node_crypto_1.randomUUID)(), company: null };
    await withDecisionAccount(admin, connection, f, async (account) => {
        const runtime = new pg_1.default.Pool({ ...connection, user: 'north_star_runtime' });
        try {
            const context = await (0, request_context_js_1.staffRequestEntry)(runtime, () => ({
                ...scope,
                digest: (0, staff_protocol_js_1.digest)(account.erpHandle),
                foreground: false,
            })).enter({});
            const base = await (0, serving_gateways_js_1.readVerifiedServing)(runtime, context);
            strict_1.default.ok(base);
            const draft = () => service.draftStaffPreview(patch, context, base);
            await strict_1.default.rejects(draft(), /customization author grant required/);
            await admin.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT tenant_id,environment_id,role_id,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application'
           FROM platform.current_policy_memberships WHERE membership_id=$1`, [account.membership]);
            // An old preview may name the same release after a rollback. Each
            // component is independent and must match before recording or reuse.
            const stale = async () => {
                for (const [part, preview] of [
                    ['missing', undefined],
                    ['fence', { ...base, fence: base.fence - 1 }],
                    ['pointer', { ...base, pointerId: (0, node_crypto_1.randomUUID)() }],
                    ['release', { ...base, releaseId: (0, node_crypto_1.randomUUID)() }],
                ]) {
                    const outcome = await service.draftStaffPreview(patch, context, preview);
                    strict_1.default.equal(outcome.status, 'refused', 'stale staff preview: ' + part);
                    if (outcome.status === 'refused')
                        strict_1.default.equal(outcome.code, 'CUSTOMIZE_DRAFT_STALE');
                }
            };
            await stale();
            const result = await draft();
            strict_1.default.equal(result.status, 'drafted');
            if (result.status !== 'drafted')
                return;
            const { rows: [row], } = await admin.query('SELECT authored_by, resulting_release_id FROM platform.customization_patches WHERE patch_id=$1', [result.patchId]);
            strict_1.default.deepEqual(row, {
                authored_by: context.principalId,
                resulting_release_id: result.releaseId,
            });
            strict_1.default.equal(result.reused, false);
            const unsigned = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId: context.tenantId,
                environmentId: context.environmentId,
                principalId: context.principalId,
            })).enter({});
            strict_1.default.equal((await service.draftStaffPreview(patch, unsigned, base)).status, 'refused', 'unsigned preview accepted');
            await stale();
            strict_1.default.deepEqual(await draft(), { ...result, reused: true });
            // An exact retry must lose access when the author grant is revoked,
            // even though the staff session and the original proposal remain live.
            const revoked = await admin.query(`UPDATE platform.current_policy_permission_grants
            SET revoked_at = clock_timestamp()
          WHERE tenant_id = $1 AND environment_id = $2
            AND role_id = (SELECT role_id FROM platform.current_policy_memberships
                            WHERE membership_id = $3)
            AND permission_id = 'northstar.runtime:permission.customize_author'
            AND resource_id = 'northstar.runtime:customization.application'
            AND revoked_at IS NULL`, [scope.tenantId, scope.environmentId, account.membership]);
            strict_1.default.equal(revoked.rowCount, 1);
            await strict_1.default.rejects(draft(), /customization author grant required/, 'revoked staff author reused a matching proposal');
        }
        finally {
            await runtime.end();
        }
    });
}
// The browser fixture already has its relying party. Issue two different
// proofs while this same target is pending, then replay the first proof.
async function approveSubmittedField(admin, connection, realm, target, author, 
/** STORAGE-ON-1: a platform upgrade admits another approval, so no second
 *  proof is played against the first. */
options = {}) {
    const f = {
        tenantId: realm.tenantId,
        environmentId: realm.environmentId,
        principal: (0, node_crypto_1.randomUUID)(),
        company: null,
    };
    await admin.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [f.tenantId, f.principal, author, (0, node_crypto_1.randomUUID)()]);
    return withDecisionAccount(admin, connection, f, async (a) => {
        const choice = {
            kind: 'customize',
            company: null,
            targets: [target],
        };
        strict_1.default.ok((await a.identity.choices(a.handle)).some((row) => row.kind === 'customize' && row.target === target), 'pending field missing from reviewer choices');
        const review = await a.identity.review(choice, a.handle);
        const finish = await passkeyCeremony(admin, a, f, choice, review.digest);
        const confirmed = await finish();
        strict_1.default.ok('proof' in confirmed && confirmed.proof);
        const proof = confirmed.proof;
        if (options.upgrade) {
            const [attempt] = await (0, staff_decisions_js_1.applyStaffDecision)(a.verifier, a.realm, {
                decision_kind: 'customize',
                company_id: null,
                proof_id: proof,
            });
            strict_1.default.ok(attempt);
            return { approver: f.principal, attempt, proof };
        }
        const second = await issueReviewed(a, f, 'customize', target, review.digest);
        const attempt = await applyCustomizationProofs(a.verifier, a.realm, proof, second);
        strict_1.default.ok(!(await a.identity.choices(a.handle)).some((row) => row.target === target), 'approved field remained a pending choice');
        return { approver: f.principal, attempt, proof };
    }, realm);
}
async function applyCustomizationProofs(verifier, realm, proof, second) {
    strict_1.default.notEqual(second, proof);
    const apply = (id) => (0, staff_decisions_js_1.applyStaffDecision)(verifier, realm, {
        decision_kind: 'customize',
        company_id: null,
        proof_id: id,
    });
    const attempts = await apply(proof);
    strict_1.default.equal(attempts.length, 1);
    strict_1.default.deepEqual(await apply(proof), attempts, 'proof replay returned another attempt');
    await strict_1.default.rejects(apply(second), /reviewed decision changed|decision scope refused|staff review is no longer pending|reviewed target|decision target/u, 'another proof approved the same field');
    return attempts[0];
}
