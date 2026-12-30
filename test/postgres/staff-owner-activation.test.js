"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-415 (estimate 175 s)
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_decision_checks_js_1 = require("../helpers/staff-decision-checks.js");
const staff_other_approver_js_1 = require("../helpers/staff-other-approver.js");
const staff_issued_invoice_js_1 = require("../helpers/staff-issued-invoice.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_priced_receipt_js_1 = require("../helpers/staff-priced-receipt.js");
// The installed release restricts one action nobody here uses to a role, so
// every design's desired state names that role and publishing re-checks it.
const RESTRICTION_ROLE = 'activation-check';
function restrictedInitial() {
    const authored = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    authored.operationRoleNarrowings = [
        {
            operationId: 'northstar.app:operation.sales_order_reopen',
            roleKey: RESTRICTION_ROLE,
        },
    ];
    return {
        authored,
        compiled: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored)),
    };
}
// OWNER-ACTIVATION-1. The owner designs, a second person approves, and the
// deployed staff worker makes the design live through the publishing service's
// own go-live checks. The test never calls the publishing service and never
// hands the worker an attempt, patch or preparation.
(0, node_test_1.default)('an independently approved owner design goes live through the activation worker and posts a bill', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, handle, visit, builder, tenantId, environmentId } = session;
        const author = session.actor.principalId;
        await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3)', [tenantId, environmentId, RESTRICTION_ROLE]);
        const restriction = (revoked) => pool.query(`UPDATE platform.current_policy_roles SET revoked_at=${revoked ? 'now()' : 'NULL'}
            WHERE tenant_id=$1 AND environment_id=$2 AND role_key=$3`, [tenantId, environmentId, RESTRICTION_ROLE]);
        // A row written past its triggers: an approval the review path never makes.
        const forge = async (set, params) => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role = replica');
                await client.query(`UPDATE platform.release_approvals SET ${set} WHERE activation_attempt_id=$1`, params);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
        };
        const before = await session.active();
        const ns = 'northstar.app:';
        const prefix = ns + 'permission.custom_supplier_';
        const current = async () => (await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, session.actor))?.releaseId;
        const counts = async (attempt) => (await pool.query(`SELECT (SELECT count(*)::int FROM platform.release_activation_attempt_outcomes WHERE activation_attempt_id=$1) AS outcomes,
                    (SELECT count(*)::int FROM platform.release_activation_swap_receipts WHERE activation_attempt_id=$1) AS swaps,
                    (SELECT count(*)::int FROM platform.release_activation_verification_receipts
                      WHERE activation_attempt_id=$1 AND status='SWAPPED_VERIFIED') AS verified`, [attempt])).rows[0];
        // The owner designs a supplier bill and payment and sends it for review.
        const opened = await visit(builder);
        strict_1.default.equal(opened.status, 200);
        const form = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)(opened.html, 'previewBase'),
            previewLabel: 'Supplier bill',
            previewType: 'text',
            previewPayableTarget: ns + 'entity.party',
            previewBillPrefix: 'SB',
            previewPayment: 'Supplier payment',
            previewPaymentPrefix: 'SP',
            previewAllocation: 'Supplier allocation',
        });
        const preview = await visit(builder, form);
        strict_1.default.equal(preview.status, 200, 'expected a supplier bill preview');
        form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
        const saved = await visit(builder, form);
        strict_1.default.equal(saved.status, 200, 'expected a saved payable proposal');
        form.delete('previewSave');
        const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
        form.set('previewReview', token);
        const sent = await visit(builder, form);
        strict_1.default.equal(sent.status, 200, 'expected a submitted payable');
        strict_1.default.match(sent.html, /Sent for review/u);
        const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
           FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, token.split('.')[0]]);
        strict_1.default.equal(pending.rowCount, 1);
        const terms = pending.rows[0].terms;
        // Unapproved: the worker finds nothing to make live.
        strict_1.default.deepEqual(await review.activations(), [], 'unapproved: activated');
        strict_1.default.equal(await current(), before.release);
        // Self-approved: the author, signed in to the identity service with
        // membership and approver eligibility, cannot review their own design.
        const identityHandle = (0, node_crypto_1.randomBytes)(32).toString('base64url');
        await pool.query(`INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
         VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`, [
            tenantId,
            environmentId,
            author,
            (0, staff_protocol_js_1.digest)(identityHandle),
            (0, node_crypto_1.randomBytes)(32),
            (0, node_crypto_1.randomBytes)(32),
        ]);
        await (0, staff_decision_checks_js_1.provisionDecisionMembership)(pool, {
            tenantId,
            environmentId,
            principal: author,
            company: null,
        });
        // The author holds approver eligibility. OWNER-SEAT-1: the install step
        // already licenses the seated owner, so the disclosed operator setup is
        // applied only when it is not already in force (batch 245).
        const eligible = await pool.query(`SELECT eligible FROM platform.release_approver_eligibility_events
          WHERE tenant_id=$1 AND principal_id=$2 ORDER BY policy_version DESC LIMIT 1`, [tenantId, author]);
        if (eligible.rows[0]?.eligible !== true)
            await pool.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [tenantId, author, (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()]);
        // SOLE-OWNER-APPROVAL-1: alone, the seated owner may approve their own
        // design; once another person could approve it, they may not.
        const alone = (await f.identity.review({ kind: 'customize', company: null, targets: [terms.preparation] }, identityHandle));
        strict_1.default.equal(alone.terms.targets[0].ownApproval?.reason, 'sole-owner');
        await (0, staff_other_approver_js_1.anotherApprover)(pool, { tenantId, environmentId });
        await strict_1.default.rejects(f.identity.review({ kind: 'customize', company: null, targets: [terms.preparation] }, identityHandle), /separate approver/u, 'self-approved: the author reviewed their own design');
        strict_1.default.deepEqual(await review.activations(), [], 'self-approved: live');
        strict_1.default.equal(await current(), before.release);
        // A second person approves with their passkey.
        const { approver, attempt } = await review.approve(terms.preparation, author);
        strict_1.default.notEqual(approver, author);
        strict_1.default.deepEqual(await counts(attempt), {
            outcomes: 0,
            swaps: 0,
            verified: 0,
        });
        const zero = { outcomes: 0, swaps: 0, verified: 0 };
        const untouched = async (message) => {
            strict_1.default.deepEqual(await counts(attempt), zero, message);
            strict_1.default.equal(await current(), before.release, message);
        };
        // A real second tenant's tick and an attempt that does not exist touch nothing.
        const other = await (0, composed_application_runtime_js_1.ensureScope)(pool, 'staff-owner-activation-other', 'production');
        strict_1.default.notEqual(other.runtime.tenantId, tenantId);
        strict_1.default.deepEqual(await review.activations({
            realm: {
                tenantId: other.runtime.tenantId,
                environmentId: other.runtime.environmentId,
            },
        }), [], 'another tenant activated this release');
        await strict_1.default.rejects((0, staff_decisions_js_1.runDecisionVerifier)(review.verifier, f.realm, (0, node_crypto_1.randomUUID)()));
        strict_1.default.equal(await current(), before.release);
        // A self-approved row, even if one existed, is not the worker's to make live.
        const row = (await pool.query('SELECT approving_human_id, staff_proof_id FROM platform.release_approvals WHERE activation_attempt_id=$1', [attempt])).rows[0];
        await forge('approving_human_id=initiating_human_id', [attempt]);
        strict_1.default.deepEqual(await review.activations(), [], 'self-approved row picked up');
        await untouched();
        await forge('approving_human_id=$2', [attempt, row.approving_human_id]);
        // Nor is an approval made through the publishing service that no staff
        // decision asked to go live.
        await forge('staff_proof_id=NULL', [attempt]);
        strict_1.default.deepEqual(await review.activations(), [], 'publishing-service approval picked up');
        await untouched();
        await forge('staff_proof_id=$2', [attempt, row.staff_proof_id]);
        // Storage not ready: with the storage worker's login unavailable, two
        // ticks report why (retryable: WAITING, never counted toward a give-up,
        // even for a worker whose limit is one failure) and leave the same
        // approval usable.
        await pool.query('ALTER ROLE north_star_module_materializer NOLOGIN');
        await pool.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='north_star_module_materializer'");
        const waiting = new Map();
        const notices = new Map();
        for (let i = 1; i <= 2; i++) {
            const [refused, ...rest] = await review.activations({
                failures: waiting,
                retryLimit: 1,
                waits: notices,
                noticeAfter: 2,
            });
            strict_1.default.deepEqual(rest, []);
            strict_1.default.equal(refused?.attempt, attempt);
            strict_1.default.ok(refused?.status === 'WAITING' &&
                /not permitted to log in/u.test(refused.reason), 'storage not ready: ' + JSON.stringify(refused));
            await untouched('storage not ready: went live');
        }
        strict_1.default.equal(waiting.size, 0, 'a retryable refusal was counted');
        // OWNER-ACTIVATION-3 (D2): a login that keeps being refused is not only
        // a log line: after two waiting passes the owner sees it on Customize,
        // in plain words, and the approval stays usable.
        const notice = await pool.query('SELECT passes, swapped, reason FROM platform.staff_activation_waits WHERE activation_attempt_id=$1', [attempt]);
        strict_1.default.equal(notice.rowCount, 1, 'waiting login not recorded');
        strict_1.default.equal(notice.rows[0].swapped, false);
        strict_1.default.match(notice.rows[0].reason, /^The staff worker's database login was refused \(28000: wrong password, or the login is not allowed\)/u);
        const waitingPage = await visit(builder);
        strict_1.default.equal(waitingPage.status, 200);
        strict_1.default.match(waitingPage.html, /An approved change is waiting to go live<\/h2><p>The staff worker has tried 2 times and keeps trying: The staff worker&#39;s database login was refused/u, 'waiting login not shown on Customize');
        // HARDEN-1 review (owner ruling 1): a waiting notice that cannot be
        // written is reported like a give-up that cannot be written: the pass
        // goes on, nothing is counted, and the next pass writes it.
        await pool.query('REVOKE INSERT ON platform.staff_activation_waits FROM north_star_activation_verifier');
        try {
            const [unwritten, ...others] = await review.activations({
                failures: waiting,
                retryLimit: 1,
                waits: notices,
                noticeAfter: 2,
            });
            strict_1.default.deepEqual(others, []);
            strict_1.default.equal(unwritten?.attempt, attempt);
            strict_1.default.ok(unwritten?.status === 'FAILED' &&
                unwritten.reason === staff_decisions_js_1.WAIT_NOT_RECORDED &&
                /permission denied for table staff_activation_waits/u.test(unwritten.detail ?? '') &&
                unwritten.failures === 0, 'a failed wait write was not reported: ' + JSON.stringify(unwritten));
            strict_1.default.equal(waiting.size, 0, 'a failed wait write was counted');
            await untouched('failed wait write: went live');
        }
        finally {
            await pool.query('GRANT INSERT ON platform.staff_activation_waits TO north_star_activation_verifier');
        }
        const [rewritten] = await review.activations({
            failures: waiting,
            retryLimit: 1,
            waits: notices,
            noticeAfter: 2,
        });
        strict_1.default.equal(rewritten?.status, 'WAITING');
        strict_1.default.equal((await pool.query('SELECT passes FROM platform.staff_activation_waits WHERE activation_attempt_id=$1', [attempt])).rows[0]?.passes, 4, 'the next pass did not write the waiting notice');
        await pool.query('ALTER ROLE north_star_module_materializer LOGIN');
        // OWNER-ACTIVATION-3 (D3): a storage login that could not log in when
        // the worker opened, and that names another role, is checked before
        // its first use once it can log in: refused, nothing goes live.
        await pool.query('CREATE ROLE oa3_storage_impostor NOLOGIN');
        await pool.query('GRANT north_star_module_materializer TO oa3_storage_impostor');
        const impostor = review.databaseUrl('oa3_storage_impostor');
        // One worker process: the fixture keeps a worker opened with these
        // logins for both passes, as `staff worker` keeps its publisher.
        const [unchecked] = await review.activations({
            failures: new Map(),
            logins: { materializer: impostor },
        });
        strict_1.default.match(JSON.stringify(unchecked), /"status":"WAITING"[^}]*not permitted to log in/u);
        await pool.query('ALTER ROLE oa3_storage_impostor LOGIN');
        const [impersonated] = await review.activations({
            failures: new Map(),
            logins: { materializer: impostor },
        });
        strict_1.default.match(JSON.stringify(impersonated), /"status":"FAILED"/u, 'unchecked storage login used: ' + JSON.stringify(impersonated));
        await untouched('unchecked storage login: went live');
        // A role the design's action restriction names, revoked after approval:
        // publishing refuses at go-live, and so does the worker.
        await restriction(true);
        const [revoked, ...more] = await review.activations();
        strict_1.default.deepEqual(more, []);
        strict_1.default.match(JSON.stringify(revoked), /"status":"REFUSED","reason":"CUSTOMIZE_TARGET_NOT_FOUND: An action restriction names a role that is inactive/u, 'revoked restriction role went live');
        await untouched();
        await restriction(false);
        // The exact-swap trigger disabled: refused. (A worker that gives an
        // attempt up records it for good: staff-owner-activation-recovery.)
        await pool.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap');
        const [unswapped] = await review.activations({ failures: new Map() });
        strict_1.default.match(JSON.stringify(unswapped), 
        // HARDEN-1: the stored reason is the fixed sentence; the cause is in
        // the worker log's redacted detail.
        /"status":"FAILED","reason":"An internal check stopped the switch\. The details are in the staff worker log; contact support\.","detail":"active_release_pointer_exact_swap is not enabled name=Error at=[^"]+","failures":1/u, 'disabled swap trigger went live');
        await untouched();
        await pool.query('ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap');
        // One full worker pass prepares storage and switches; the reader sees
        // the candidate only after verification.
        strict_1.default.deepEqual(await review.activations(), [
            { attempt, status: 'SWAPPED_VERIFIED' },
        ]);
        strict_1.default.equal(await current(), terms.candidate);
        const once = await counts(attempt);
        strict_1.default.deepEqual(once, {
            outcomes: once.outcomes,
            swaps: 1,
            verified: 1,
        });
        // Replay: the next tick finds nothing and changes nothing.
        strict_1.default.deepEqual(await review.activations(), [], 'replay re-activated');
        strict_1.default.deepEqual(await counts(attempt), once);
        strict_1.default.equal(await current(), terms.candidate);
        // The inventory scope moved with the release: the owner posts stock.
        await (0, staff_priced_receipt_js_1.staffPricedReceipt)(f, handle, await (0, staff_preview_client_js_1.createMaterial)(f, handle));
        // The live design is used: post one supplier bill.
        const model = await session.active();
        strict_1.default.equal(model.release, terms.candidate);
        const grant = (0, staff_planning_session_js_1.planGrant)(f, model.permissions);
        for (const suffix of [
            'bill_read',
            'bill_create',
            'bill_lines_read',
            'bill_lines_create',
            'bill_action_issue',
        ])
            await grant(prefix + suffix);
        const scope = [tenantId, environmentId, f.company];
        await pool.query("INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')", scope);
        await pool.query('INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)', scope);
        for (const [code, role] of [
            ['2000', 'payable'],
            ['5000', 'expense'],
        ])
            await pool.query('INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)', [...scope, code, 'northstar.ledger:role.' + role]);
        const { create } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
        const supplier = await create('party', {
            number: 'S-02',
            name: 'Supplier B',
        });
        const day = (await pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone])).rows[0].day;
        const bill = await create('custom_supplier_bill', { name: 'Inspection', currency: 'CAD', document_date: day }, { supplier });
        await create('custom_supplier_bill_lines', { line_number: '1', item: 'Inspection', amount: '12.34' }, { parent: bill });
        const { entry, operationGateway, invoke, ledger } = await (0, staff_issued_invoice_js_1.staffBillingCommands)(f, handle);
        strict_1.default.deepEqual(await ledger(), [], 'a draft posted a journal');
        const operationId = ns + 'operation.custom_supplier_bill_action_issue';
        const confirmation = await entry.run({}, (view) => operationGateway.prepareIssueConfirmation(view, operationId, bill, f.company));
        await invoke({
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: confirmation.review.input,
            confirmationGrant: confirmation.grant,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
        });
        const posted = await ledger();
        strict_1.default.deepEqual(posted.map((row) => [row.record_id, row.role_id, row.side, row.amount]), [
            [bill, 'northstar.ledger:role.expense', 'D', '1234'],
            [bill, 'northstar.ledger:role.payable', 'C', '1234'],
        ]);
    }, { drafts: true, initial: restrictedInitial() });
});
