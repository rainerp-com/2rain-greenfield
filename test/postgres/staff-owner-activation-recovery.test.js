"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-95 (estimate 565 s)
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const release_activation_service_js_1 = require("../../packages/postgres-provider/src/release-activation-service.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_priced_receipt_js_1 = require("../helpers/staff-priced-receipt.js");
class CutBeforeVerification extends release_activation_service_js_1.PostgresReleaseActivationService {
    verifyActivation() {
        throw new Error('cut between the swap and its verification');
    }
}
// OWNER-ACTIVATION-2. The staff deployment starts the worker as its own
// process (`staff services`); approved designs go live with no operator
// command even when a go-live was cut, an expired or superseded approval is
// never picked up, and an attempt given up is recorded for good and shown to
// the owner on the Customize screen with its reason.
(0, node_test_1.default)('the deployed staff worker process finishes cut go-lives, skips stale approvals and shows give-ups on Customize', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, handle, visit, builder, tenantId, environmentId } = session;
        const author = session.actor.principalId;
        const current = async () => (await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, session.actor))?.releaseId;
        const counts = async (attempt) => (await pool.query(`SELECT (SELECT count(*)::int FROM platform.release_activation_swap_receipts WHERE activation_attempt_id=$1) AS swaps,
                    (SELECT count(*)::int FROM platform.release_activation_verification_receipts
                      WHERE activation_attempt_id=$1 AND status='SWAPPED_VERIFIED') AS verified`, [attempt])).rows[0];
        const forge = async (attempt, set, params) => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role = replica');
                await client.query(`UPDATE platform.release_approvals SET ${set} WHERE activation_attempt_id=$1`, [attempt, ...params]);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
        };
        // OWNER-ACTIVATION-3: an attempt forged to be a staff-approved upgrade
        // (no Customize change, an upgrade id), or pointed at another change;
        // `undo` restores the row exactly.
        const prepare = async (attempt, set, params) => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role = replica');
                const before = await client.query(`SELECT prep.staff_review_patch_id AS patch, approval.customization_upgrade_id AS upgrade
               FROM platform.release_approvals AS approval
               JOIN platform.release_activation_preparations AS prep USING (tenant_id, environment_id, preparation_id)
              WHERE approval.activation_attempt_id = $1`, [attempt]);
                await client.query(`UPDATE platform.release_activation_preparations AS prep SET ${set}
               FROM platform.release_approvals AS approval
              WHERE approval.activation_attempt_id = $1
                AND (prep.tenant_id, prep.environment_id, prep.preparation_id)
                  = (approval.tenant_id, approval.environment_id, approval.preparation_id)`, [attempt, ...params]);
                await client.query('COMMIT');
                return before.rows[0];
            }
            finally {
                client.release();
            }
        };
        const asUpgrade = async (attempt) => {
            const was = await prepare(attempt, 'staff_review_patch_id = NULL', []);
            await forge(attempt, 'customization_upgrade_id = gen_random_uuid()', []);
            return async () => {
                await prepare(attempt, 'staff_review_patch_id = $2', [was.patch]);
                await forge(attempt, 'customization_upgrade_id = $2', [was.upgrade]);
            };
        };
        const settingsPage = '/?customize=activation';
        const setUpgrades = async (value) => {
            const page = await visit(settingsPage, new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                activationUpgrades: value,
            }));
            strict_1.default.equal(page.status, 200, 'go-live setting not saved');
            strict_1.default.match(page.html, /data-activation-settings-saved/u);
            strict_1.default.match(page.html, new RegExp(`data-activation-upgrades="${value}"`, 'u'));
        };
        // The owner adds one optional field and sends it for review.
        const submit = async (label) => {
            const opened = await visit(builder);
            strict_1.default.equal(opened.status, 200);
            const form = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)(opened.html, 'previewBase'),
                previewLabel: label,
                previewType: 'text',
            });
            const preview = await visit(builder, form);
            strict_1.default.equal(preview.status, 200, 'expected a preview of ' + label);
            form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
            const saved = await visit(builder, form);
            strict_1.default.equal(saved.status, 200, 'expected a saved ' + label);
            form.delete('previewSave');
            const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
            form.set('previewReview', token);
            const sent = await visit(builder, form);
            strict_1.default.match(sent.html, /Sent for review/u);
            const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
             FROM platform.release_activation_preparations
            WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, token.split('.')[0]]);
            strict_1.default.equal(pending.rowCount, 1);
            return pending.rows[0].terms;
        };
        const approve = async (terms) => ({
            ...terms,
            ...(await review.approve(terms.preparation, author)),
        });
        const env = (mode) => ({
            ...process.env,
            STAFF_TENANT_ID: f.realm.tenantId,
            STAFF_ENVIRONMENT_ID: f.realm.environmentId,
            STAFF_ERP_ORIGIN: f.realm.erpOrigin,
            STAFF_IDENTITY_ORIGIN: f.realm.identityOrigin,
            STAFF_RP_ID: f.realm.rpId,
            STAFF_ACTIVATION_DATABASE_URL: review.databaseUrl('north_star_activation_verifier'),
            STAFF_PUBLISHING_DATABASE_URL: review.databaseUrl('postgres'),
            // Withheld from the worker by the composition: never reaches it.
            STAFF_IDENTITY_DATABASE_URL: review.databaseUrl('postgres'),
            ...(mode === 'services'
                ? { STAFF_SERVICES: 'worker', STAFF_WORKER_INTERVAL_SECONDS: '1' }
                : {}),
        });
        const staff = (mode) => {
            const child = (0, node_child_process_1.spawn)(process.execPath, ['--import', 'tsx', 'apps/api/src/staff-main.ts', mode], { env: env(mode), stdio: ['ignore', 'pipe', 'pipe'] });
            let output = '';
            child.stdout.on('data', (chunk) => (output += String(chunk)));
            child.stderr.on('data', (chunk) => (output += String(chunk)));
            const exit = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
            return { child, exit, output: () => output };
        };
        const before = await session.active();
        const a = await approve(await submit('Inspection note'));
        // A go-live cut after the swap commits and before it verifies.
        const cut = await review.activations({
            failures: new Map(),
            seams: {
                activationKernel: () => new CutBeforeVerification(review.verifier, {
                    transaction: request_context_js_1.withActivationVerifierTransaction,
                }),
            },
        });
        strict_1.default.deepEqual(cut.map((outcome) => outcome.attempt), [a.attempt]);
        strict_1.default.match(JSON.stringify(cut[0]), /cut between the swap/u);
        strict_1.default.deepEqual(await counts(a.attempt), { swaps: 1, verified: 0 });
        strict_1.default.equal(await current(), before.release, 'unverified swap served');
        // The deployment's composition starts the worker process; with no
        // operator command it finishes A's verification and serves A.
        const services = staff('services');
        try {
            const deadline = Date.now() + 120_000;
            while ((await counts(a.attempt)).verified !== 1 ||
                (await current()) !== a.candidate) {
                strict_1.default.ok(Date.now() < deadline, 'the worker process did not finish the cut go-live: ' +
                    services.output());
                await new Promise((resolve) => setTimeout(resolve, 500));
            }
        }
        finally {
            services.child.kill('SIGTERM');
        }
        strict_1.default.equal(await services.exit, 0, services.output());
        strict_1.default.match(services.output(), /STAFF_SERVICES_STARTED \["worker"\]/u);
        strict_1.default.match(services.output(), new RegExp(`"attempt":"${a.attempt}","status":"SWAPPED_VERIFIED"`, 'u'));
        strict_1.default.deepEqual(await counts(a.attempt), { swaps: 1, verified: 1 });
        // E, approved against the live release: while its approval names the
        // release A replaced (a fence behind the live pointer), or once it has
        // expired, no worker picks it up; current again, it goes live below.
        const e = await approve(await submit('Pallet tag'));
        // BATCH-250C: a worker pass now also closes a stale approval for good
        // (migration 0219; staff-settle-failed-go-live). The staleness here is
        // forged and taken back, so the forgery also marks E's staged storage
        // as already released, which is what that step skips.
        const settled = async (released) => {
            const marked = await pool.query(`UPDATE platform.staff_customize_review_requests AS request
              SET generation_released = $2
             FROM platform.release_approvals AS approval
            WHERE approval.activation_attempt_id = $1
              AND request.preparation_id = approval.preparation_id`, [e.attempt, released]);
            strict_1.default.equal(marked.rowCount, 1);
        };
        const stale = async (set, undo, message) => {
            await settled(true);
            await forge(e.attempt, set, []);
            strict_1.default.deepEqual(await review.activations({ failures: new Map() }), [], message);
            strict_1.default.deepEqual(await counts(e.attempt), { swaps: 0, verified: 0 });
            await forge(e.attempt, undo, []);
            await settled(false);
        };
        await stale('expected_fence = expected_fence - 1', 'expected_fence = expected_fence + 1', 'superseded approval rediscovered');
        await stale("decided_at = decided_at - interval '100 years', expires_at = expires_at - interval '100 years'", "decided_at = decided_at + interval '100 years', expires_at = expires_at + interval '100 years'", 'expired approval rediscovered');
        // A go-live cut after verification, before the inventory scopes move:
        // stock refuses until one worker pass (`staff activations`, a process)
        // repairs the scopes, with nothing left to activate.
        const material = await (0, staff_preview_client_js_1.createMaterial)(f, handle);
        const [scopeCut, ...rest] = await review.activations({
            failures: new Map(),
            seams: {
                afterSwapBeforeScope: async () => {
                    throw new Error('cut before the inventory scopes moved');
                },
            },
        });
        strict_1.default.deepEqual(rest, []);
        strict_1.default.equal(scopeCut?.attempt, e.attempt);
        strict_1.default.deepEqual(await counts(e.attempt), { swaps: 1, verified: 1 });
        // Every inventory scope still names the replaced release root.
        const staleScopes = async () => (await pool.query(`SELECT count(*)::int AS stale
               FROM platform.inventory_posting_configurations AS scope
               JOIN platform.tenant_releases AS live
                 ON live.tenant_id = scope.tenant_id
                AND live.environment_id = scope.environment_id
                AND live.release_id = $3
              WHERE scope.tenant_id = $1 AND scope.environment_id = $2
                AND scope.contract_release_root IS DISTINCT FROM live.content_hash`, [tenantId, environmentId, e.candidate])).rows[0].stale;
        strict_1.default.equal(await current(), e.candidate);
        strict_1.default.ok((await staleScopes()) > 0, 'the scope cut moved the scopes');
        const once = staff('activations');
        strict_1.default.equal(await once.exit, 0, once.output());
        strict_1.default.match(once.output(), /"activations":\[\]/u);
        // The owner posts stock on the live release.
        await (0, staff_priced_receipt_js_1.staffPricedReceipt)(f, handle, material);
        strict_1.default.equal(await staleScopes(), 0);
        // OWNER-ACTIVATION-3 (T1): a design made live for the first time by a
        // spawned worker process (`staff activations`), reading the deployed
        // release files from their default paths.
        const h = await approve(await submit('Bay number'));
        const first = staff('activations');
        strict_1.default.equal(await first.exit, 0, first.output());
        strict_1.default.match(first.output(), new RegExp(`"attempt":"${h.attempt}","status":"SWAPPED_VERIFIED"`, 'u'));
        strict_1.default.equal(await current(), h.candidate);
        // OWNER-ACTIVATION-3 (item 3): the owner's go-live setting, on its own
        // page: automatic is the default and shown as Recommended; the owner
        // holds upgrades; nobody but an owner may change it.
        const shown = await visit(settingsPage);
        strict_1.default.equal(shown.status, 200);
        strict_1.default.match(shown.html, /data-activation-upgrades="automatic"/u);
        strict_1.default.match(shown.html, /value="automatic" checked> Make it live automatically \(Recommended\)/u);
        await setUpgrades('hold');
        const notOwner = await pool.connect();
        try {
            await notOwner.query('BEGIN');
            await notOwner.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                  set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, h.approver]);
            await notOwner.query('SET LOCAL ROLE north_star_runtime');
            await strict_1.default.rejects(notOwner.query("SELECT platform.staff_activation_settings_set('automatic')"), /staffActivation\.ownerOnly/u, 'a non-owner changed the go-live setting');
        }
        finally {
            await notOwner.query('ROLLBACK');
            notOwner.release();
        }
        // OWNER-ACTIVATION-3 (D5, D6): an upgrade whose switch committed and was
        // cut before verifying is finished even while upgrades are held (by the
        // owner and by the deployment), and is never given up, even by a worker
        // already past its limit; the database refuses such a give-up too.
        const k = await approve(await submit('Shelf code'));
        const kCut = await review.activations({
            failures: new Map(),
            seams: {
                activationKernel: () => new CutBeforeVerification(review.verifier, {
                    transaction: request_context_js_1.withActivationVerifierTransaction,
                }),
            },
        });
        strict_1.default.deepEqual(kCut.map((outcome) => outcome.attempt), [k.attempt]);
        strict_1.default.deepEqual(await counts(k.attempt), { swaps: 1, verified: 0 });
        await strict_1.default.rejects(pool.query(`INSERT INTO platform.staff_activation_give_ups
             (tenant_id, environment_id, activation_attempt_id, failures, reason)
           VALUES ($1, $2, $3, 5, 'cut')`, [tenantId, environmentId, k.attempt]), /staffActivation\.giveUpSwapped/u, 'a give-up was written for an attempt whose switch committed');
        const undoK = await asUpgrade(k.attempt);
        const pastLimit = new Map([
            [
                k.attempt,
                { count: 1, reason: 'cut between the swap and its verification' },
            ],
        ]);
        // The activation tick alone: the forged row is restored before the
        // next pass repairs serving (lineage reads the real change).
        const held = await review.activations({
            realm: { tenantId, environmentId },
            failures: pastLimit,
            retryLimit: 1,
            upgrades: false,
        });
        strict_1.default.notEqual(held[0]?.status, 'GAVE_UP', 'committed switch given up');
        strict_1.default.deepEqual(held, [{ attempt: k.attempt, status: 'SWAPPED_VERIFIED' }], 'held committed upgrade not finished');
        await undoK();
        strict_1.default.deepEqual(await review.activations({ failures: new Map() }), []);
        strict_1.default.equal(await current(), k.candidate);
        // G: a forged approval by the change's own author (not the release's
        // maker) is refused by the publishing service itself.
        const g = await approve(await submit('Carrier code'));
        // Forged rows are checked by the activation tick alone: the decision
        // verifier would re-apply G's passkey decision to a forged row.
        const realm = { tenantId, environmentId };
        // OWNER-ACTIVATION-3 (item 3): G forged as a staff-approved upgrade is
        // not picked up while the owner holds upgrades; once the owner chooses
        // automatic it is (refused here: no such upgrade exists), unless the
        // deployment forces upgrades off.
        const undoG = await asUpgrade(g.attempt);
        strict_1.default.deepEqual(await review.activations({ realm, failures: new Map() }), [], 'held upgrade picked up');
        await setUpgrades('automatic');
        const automatic = await review.activations({
            realm,
            failures: new Map(),
        });
        strict_1.default.deepEqual(automatic.map((outcome) => [outcome.attempt, outcome.status]), [[g.attempt, 'REFUSED']], 'automatic upgrade not picked up');
        strict_1.default.deepEqual(await review.activations({
            realm,
            failures: new Map(),
            upgrades: false,
        }), [], 'deployment hold ignored');
        await undoG();
        strict_1.default.deepEqual(await counts(g.attempt), { swaps: 0, verified: 0 });
        // OWNER-ACTIVATION-3 (D4): G pointed at a change that is already live
        // (H's): done, not a failure, never counted or given up.
        const hPatch = (await pool.query(`SELECT prep.staff_review_patch_id AS patch
             FROM platform.release_approvals AS approval
             JOIN platform.release_activation_preparations AS prep USING (tenant_id, environment_id, preparation_id)
            WHERE approval.activation_attempt_id = $1`, [h.attempt])).rows[0].patch;
        const wasG = await prepare(g.attempt, 'staff_review_patch_id = $2', [
            hPatch,
        ]);
        const live = new Map();
        strict_1.default.deepEqual(await review.activations({ realm, failures: live, retryLimit: 1 }), [{ attempt: g.attempt, status: 'ALREADY_LIVE' }], 'an already-live change reported as a failure');
        strict_1.default.equal(live.size, 0, 'an already-live change was counted');
        await prepare(g.attempt, 'staff_review_patch_id = $2', [wasG.patch]);
        await forge(g.attempt, 'initiating_human_id=$2, approving_human_id=$3', [
            g.approver,
            author,
        ]);
        const [own] = await review.activations({ failures: new Map() });
        strict_1.default.match(JSON.stringify(own), /"status":"REFUSED","reason":"CUSTOMIZE_NOT_APPROVED: this change was approved by its own author"/u, 'author-approved change went live');
        strict_1.default.deepEqual(await counts(g.attempt), { swaps: 0, verified: 0 });
        await forge(g.attempt, 'initiating_human_id=$2, approving_human_id=$3', [
            author,
            g.approver,
        ]);
        // HARDEN-1: an upgrade's own author need not be the candidate release's
        // maker (an upgrade reuses a release already staged for its root,
        // whoever staged it). G, presented as an upgrade the approver drafted
        // over a release the author made, is refused as self-approved.
        const upgradeId = (0, node_crypto_1.randomUUID)();
        const reviewed = (await pool.query(`SELECT preparation_id::text AS preparation, staff_review_patch_id::text AS patch
             FROM platform.release_activation_preparations
            WHERE preparation_id=(SELECT preparation_id FROM platform.release_approvals WHERE activation_attempt_id=$1)`, [g.attempt])).rows[0];
        strict_1.default.ok(reviewed.patch);
        const raw = await pool.connect();
        try {
            await raw.query('BEGIN');
            await raw.query('SET LOCAL session_replication_role = replica');
            const drafted = await raw.query(`INSERT INTO platform.customization_upgrades
             (tenant_id,environment_id,upgrade_id,source_release_id,base_release_id,candidate_release_id,
              candidate_revision_id,payload,payload_digest,authored_by,compiler_acknowledgement)
           SELECT p.tenant_id,p.environment_id,$4,prep.expected_release_id,prep.expected_release_id,
                  p.resulting_release_id,p.resulting_revision_id,v.payload,encode(sha256(v.payload),'hex'),
                  $5,p.compiler_acknowledgement
             FROM platform.release_approvals a
             JOIN platform.release_activation_preparations prep USING (tenant_id,environment_id,preparation_id)
             JOIN platform.customization_patches p
               ON (p.tenant_id,p.environment_id,p.patch_id)=(a.tenant_id,a.environment_id,prep.staff_review_patch_id)
            CROSS JOIN LATERAL (SELECT convert_to(jsonb_build_object(
               'version','northstar.customization-upgrade/v1','sourceReleaseId',prep.expected_release_id,
               'baseReleaseId',prep.expected_release_id,'candidateReleaseId',p.resulting_release_id,
               'candidateRevisionId',p.resulting_revision_id,'patchIds',jsonb_build_array(p.patch_id))::text,'UTF8') AS payload) v
            WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.activation_attempt_id=$3`, [tenantId, environmentId, g.attempt, upgradeId, g.approver]);
            strict_1.default.equal(drafted.rowCount, 1);
            const maker = await raw.query(`SELECT r.created_by::text AS maker FROM platform.customization_upgrades u
             JOIN platform.tenant_releases r
               ON (r.tenant_id,r.environment_id,r.release_id)=(u.tenant_id,u.environment_id,u.candidate_release_id)
            WHERE u.upgrade_id=$1`, [upgradeId]);
            strict_1.default.notEqual(maker.rows[0]?.maker, g.approver, 'upgrade author is the maker');
            await raw.query('UPDATE platform.release_activation_preparations SET staff_review_patch_id=NULL WHERE preparation_id=$1', [reviewed.preparation]);
            await raw.query('UPDATE platform.release_approvals SET customization_upgrade_id=$2 WHERE activation_attempt_id=$1', [g.attempt, upgradeId]);
            await raw.query('COMMIT');
        }
        finally {
            raw.release();
        }
        const [ownUpgrade, ...others] = await review.activations({
            failures: new Map(),
        });
        strict_1.default.deepEqual(others, []);
        strict_1.default.match(JSON.stringify(ownUpgrade), /"status":"REFUSED","reason":"CUSTOMIZE_NOT_APPROVED: this change was approved by its own author"/u, 'an upgrade approved by its own author went live');
        strict_1.default.deepEqual(await counts(g.attempt), { swaps: 0, verified: 0 });
        const restore = await pool.connect();
        try {
            await restore.query('BEGIN');
            await restore.query('SET LOCAL session_replication_role = replica');
            await restore.query('UPDATE platform.release_approvals SET customization_upgrade_id=NULL WHERE activation_attempt_id=$1', [g.attempt]);
            await restore.query('UPDATE platform.release_activation_preparations SET staff_review_patch_id=$2 WHERE preparation_id=$1', [reviewed.preparation, reviewed.patch]);
            await restore.query('DELETE FROM platform.customization_upgrades WHERE upgrade_id=$1', [upgradeId]);
            await restore.query('COMMIT');
        }
        finally {
            restore.release();
        }
        // A refusal that keeps happening: a worker whose limit is one failure
        // gives G up once, records why, and never picks it up again, even
        // after a restart and after the cause is fixed.
        await pool.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap');
        const bounded = new Map();
        const [unswapped] = await review.activations({
            failures: bounded,
            retryLimit: 1,
        });
        // HARDEN-1 (L1): a person sees a fixed sentence; the raw error is in
        // the worker's log detail only.
        // The log detail keeps the error's name and where it was raised
        // (file:line, owner ruling 5), never a value.
        const { detail: unswappedDetail, ...unswappedRest } = unswapped;
        strict_1.default.deepEqual(unswappedRest, {
            attempt: g.attempt,
            status: 'FAILED',
            reason: staff_decisions_js_1.UNEXPECTED_ACTIVATION_FAILURE,
            failures: 1,
        });
        strict_1.default.match(unswappedDetail ?? '', /^active_release_pointer_exact_swap is not enabled name=Error at=\S+\.ts:\d+:\d+(?:,[^\s,]+:\d+:\d+)?$/u);
        // HARDEN-1 (L3): a give-up that cannot be written is reported, does not
        // throw out of the pass, and is written on the next pass.
        await pool.query('REVOKE INSERT ON platform.staff_activation_give_ups FROM north_star_activation_verifier');
        try {
            const [unrecorded, ...more] = await review.activations({
                failures: bounded,
                retryLimit: 1,
            });
            strict_1.default.deepEqual(more, []);
            // Past its limit the attempt is not tried again; only the give-up
            // write is, and it failed.
            strict_1.default.ok(unrecorded?.status === 'FAILED' &&
                unrecorded.reason !== staff_decisions_js_1.UNEXPECTED_ACTIVATION_FAILURE, 'retried past its limit');
            strict_1.default.equal(unrecorded.reason, staff_decisions_js_1.GIVE_UP_NOT_RECORDED);
            strict_1.default.match(unrecorded.detail ?? '', /permission denied for table staff_activation_give_ups/u);
            strict_1.default.equal(unrecorded.failures, 1);
        }
        finally {
            await pool.query('GRANT INSERT ON platform.staff_activation_give_ups TO north_star_activation_verifier');
        }
        strict_1.default.deepEqual(await review.activations({ failures: bounded, retryLimit: 1 }), [
            {
                attempt: g.attempt,
                status: 'GAVE_UP',
                reason: staff_decisions_js_1.UNEXPECTED_ACTIVATION_FAILURE,
                failures: 1,
            },
        ], 'retried past its limit');
        strict_1.default.deepEqual(await review.activations({ failures: bounded, retryLimit: 1 }), [], 'given-up attempt rediscovered');
        await pool.query('ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap');
        strict_1.default.deepEqual(await review.activations({ failures: new Map() }), [], 'given-up attempt rediscovered after a restart');
        strict_1.default.deepEqual(await counts(g.attempt), { swaps: 0, verified: 0 });
        const given = await pool.query('SELECT failures, reason FROM platform.staff_activation_give_ups WHERE activation_attempt_id=$1', [g.attempt]);
        // OWNER-ACTIVATION-3 (D7): the owner's reason is plain; the internal
        // message stays in the worker's own output (`unswapped` above).
        strict_1.default.deepEqual(given.rows, [
            { failures: 1, reason: staff_decisions_js_1.UNEXPECTED_ACTIVATION_FAILURE },
        ]);
        // The owner sees it on the Customize screen, with the fixed sentence
        // and never the raw error.
        const page = await visit(builder);
        strict_1.default.equal(page.status, 200);
        strict_1.default.doesNotMatch(page.html, /exact_swap/u, 'internal text shown');
        // HARDEN-1 review L1: the notice names the change and its attempt id.
        strict_1.default.match(page.html, new RegExp('<h2>An approved change did not go live</h2><p><strong>“Carrier code”</strong> \\(attempt <code>' +
            g.attempt +
            '</code>\\)\\. It was refused 1 times and will not be retried: An internal check stopped the switch\\. The details are in the staff worker log; contact support\\.</p>', 'u'), 'give-up not shown on Customize, or without naming its change');
        strict_1.default.doesNotMatch(page.html, /active_release_pointer_exact_swap/u, 'raw exception text reached a person');
        // HARDEN-1 (L2): migration 0190's rules, observed as behaviour.
        const scoped = async (login, tenant, sql, params = []) => {
            const client = await login.connect();
            try {
                await client.query('BEGIN');
                await client.query(`SELECT set_config('north_star.tenant_id',$1,true),
                    set_config('north_star.environment_id',$2,true),
                    set_config('north_star.principal_id',$3,true)`, [tenant, environmentId, author]);
                return await client.query(sql, params);
            }
            finally {
                await client.query('ROLLBACK').catch(() => undefined);
                client.release();
            }
        };
        const refusal = async (work) => {
            try {
                await work;
            }
            catch (error) {
                return error instanceof Error ? error.message : String(error);
            }
            return 'accepted';
        };
        const insertGiveUp = `INSERT INTO platform.staff_activation_give_ups
          (tenant_id,environment_id,activation_attempt_id,failures,reason) VALUES ($1,$2,$3,1,'probe')`;
        const readGiveUps = 'SELECT activation_attempt_id::text AS attempt FROM platform.staff_activation_give_ups';
        // Each login reads its own tenant's row; another tenant's context in
        // the same environment reads none, and cannot write one.
        for (const login of [review.runtime, review.verifier])
            strict_1.default.deepEqual((await scoped(login, tenantId, readGiveUps)).rows, [
                { attempt: g.attempt },
            ]);
        const stranger = (0, node_crypto_1.randomUUID)();
        for (const login of [review.runtime, review.verifier])
            strict_1.default.deepEqual((await scoped(login, stranger, readGiveUps)).rows, [], 'a give-up was readable across tenants');
        strict_1.default.match(await refusal(scoped(review.verifier, stranger, insertGiveUp, [
            tenantId,
            environmentId,
            e.attempt,
        ])), /row-level security|staffActivation\.giveUpNotStaffAttempt/u, 'a give-up was writable across tenants');
        // The signed-in runtime cannot write one, so nobody signed in can
        // suppress someone else's go-live.
        strict_1.default.match(await refusal(scoped(review.runtime, tenantId, insertGiveUp, [
            tenantId,
            environmentId,
            e.attempt,
        ])), /permission denied for table staff_activation_give_ups/u, 'the signed-in runtime wrote a give-up');
        // The worker cannot change or remove one; even the owner's update,
        // delete and truncate raise: a give-up is history.
        for (const sql of [
            "UPDATE platform.staff_activation_give_ups SET reason='changed'",
            'DELETE FROM platform.staff_activation_give_ups',
        ])
            strict_1.default.match(await refusal(scoped(review.verifier, tenantId, sql)), /permission denied for table staff_activation_give_ups/u);
        for (const sql of [
            "UPDATE platform.staff_activation_give_ups SET reason='changed'",
            'DELETE FROM platform.staff_activation_give_ups',
            'TRUNCATE platform.staff_activation_give_ups',
        ])
            strict_1.default.match(await refusal(pool.query(sql)), /staffActivation\.giveUpImmutable/u, sql + ' changed a give-up');
        // Only a staff attempt that never verified can be given up: not one
        // that verified (E), not one whose approval has no staff proof.
        strict_1.default.match(await refusal(scoped(review.verifier, tenantId, insertGiveUp, [
            tenantId,
            environmentId,
            e.attempt,
        ])), 
        // HARDEN-1 r2 B1: a verified attempt's swap receipt exists too, so
        // either refusal (the verified clause or the swapped one) stands.
        /staffActivation\.(?:giveUpNotStaffAttempt|giveUpSwapped)/u, 'a verified attempt was given up');
        const unproved = await pool.query(`SELECT att.activation_attempt_id::text AS attempt
           FROM platform.release_activation_attempts att
          WHERE att.tenant_id=$1 AND att.environment_id=$2
            AND NOT EXISTS (SELECT FROM platform.release_approvals a
              WHERE (a.tenant_id,a.environment_id,a.activation_attempt_id)=(att.tenant_id,att.environment_id,att.activation_attempt_id)
                AND a.staff_proof_id IS NOT NULL)
          LIMIT 1`, [tenantId, environmentId]);
        strict_1.default.equal(unproved.rowCount, 1, 'expected an attempt with no staff proof');
        strict_1.default.match(await refusal(scoped(review.verifier, tenantId, insertGiveUp, [
            tenantId,
            environmentId,
            unproved.rows[0].attempt,
        ])), /staffActivation\.giveUpNotStaffAttempt/u, 'an attempt without a staff proof was given up');
        strict_1.default.deepEqual((await pool.query(readGiveUps)).rows, [
            { attempt: g.attempt },
        ]);
    }, { drafts: true });
});
