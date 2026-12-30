"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-91 (estimate 572 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const staff_drafting_js_1 = require("../../apps/api/src/staff-drafting.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_publisher_js_1 = require("../../apps/api/src/staff-publisher.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const customization_upgrade_suite_js_1 = require("../helpers/customization-upgrade-suite.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_builder_preview_js_1 = require("../helpers/staff-builder-preview.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
// STAFF-APPROVAL-MERGE-1 (review B1, orchestrator rulings 1 to 3). Storage a
// worker staged and then abandoned is only marked expired: its column stays,
// and the storage checker refuses every other storage change whose plan does
// not name it. So every refusal that can be known before staging is asked
// before staging, in both paths, through one verifier-only read function
// that runs the inserting functions' own checks (platform.staff_preparation_refusal).
//  1. A storage request whose author signed out before the pass is refused
//     without staging; a different field is then prepared and goes live.
//  2. A platform upgrade that adds storage, drafted while a field waits for a
//     decision, is refused without staging (the competing plan check); the
//     waiting field is approved and goes live.
//  3. The residual STORAGE-RETIRE-1 took over: a refusal that lands only
//     after staging (here the author signs out while the worker stages)
//     still leaves its column; the storage checker accounts for it, so a
//     different field is prepared and goes live, and the raced field drafted
//     again reuses the inert column (BATCH-248A; was STORAGE_REFUSED).
//  4. An ERP set to STAFF_ERP_DRAFTING=no-storage does not
//     send a change that adds storage for review, with a sentence for the
//     author; a staff role is sent.
(0, node_test_1.default)('a storage change refused before staging leaves nothing behind; an upgrade never stages beside a waiting field; the post-staging residual is explicit', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        strict_1.default.ok(review);
        const { pool, realm } = f;
        const { tenantId, environmentId } = realm;
        const enter = (handle) => (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        let handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        let owner = await enter(handle);
        const signOut = async (signedIn) => {
            await pool.query('UPDATE platform.staff_sessions SET revoked_at=now() WHERE application_digest=$1', [(0, staff_protocol_js_1.digest)(signedIn)]);
        };
        const signInAgain = async () => {
            handle = await (0, staff_preview_client_js_1.ownerSession)(f);
            owner = await enter(handle);
        };
        const base = async () => {
            const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
            strict_1.default.ok(live);
            return {
                pointerId: live.pointerId,
                releaseId: live.releaseId,
                fence: live.fence,
            };
        };
        const field = (label, entity) => ({
            kind: 'addField',
            entity: ns + entity,
            field: { type: 'text', label },
            screens: 'record',
        });
        const drafted = async (change) => {
            const outcome = await review.drafting.draftStaffPreview(change, owner, await base());
            strict_1.default.equal(outcome.status, 'drafted', JSON.stringify(outcome));
            return outcome;
        };
        const request = async (patch) => review.drafting.requestStaffReview(patch, owner, await base());
        const pass = async () => (await review.prepareRequested()).map((outcome) => outcome.status === 'REFUSED' ? outcome.code : outcome.status);
        const requestRow = async (patch) => (await pool.query(`SELECT status, refusal_code, generation_id FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC, request_id LIMIT 1`, [patch])).rows[0];
        const generationsFor = async (target) => (await pool.query(`SELECT state FROM north_star_internal.module_storage_generations
              WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3 ORDER BY created_at`, [tenantId, environmentId, target])).rows.map((row) => row.state);
        const preparationFor = async (patch) => (await pool.query(`SELECT p.preparation_id FROM platform.release_activation_preparations p
               JOIN platform.customization_patches k
                 ON (k.tenant_id,k.environment_id,k.resulting_release_id)=(p.tenant_id,p.environment_id,p.target_release_id)
              WHERE k.patch_id=$1 AND p.reviewed_diff IS NOT NULL ORDER BY p.created_at DESC LIMIT 1`, [patch])).rows[0]?.preparation_id;
        const goesLive = async (patch) => {
            const preparation = await preparationFor(patch);
            strict_1.default.ok(preparation, 'no review was prepared');
            await review.approve(preparation, owner.principalId);
            strict_1.default.deepEqual((await review.activations()).map((outcome) => outcome.status), ['SWAPPED_VERIFIED'], 'the approved field did not go live');
        };
        // 1. The author signs out after sending a field for review and before
        // the worker prepares it. Unchanged code (measured in this lane): the
        // worker staged the column, then the inserting function answered
        // SESSION_ENDED; the expired generation's column was surplus for every
        // other plan, and the next field was refused STORAGE_REFUSED
        // (CATALOG_DRIFT). Now the refusal is asked before staging.
        const abandoned = await drafted(field('Abandoned dock note', 'entity.location'));
        await request(abandoned.patchId);
        await signOut(handle);
        strict_1.default.deepEqual(await pass(), ['SESSION_ENDED']);
        const abandonedRow = await requestRow(abandoned.patchId);
        strict_1.default.deepEqual([abandonedRow?.status, abandonedRow?.refusal_code], ['REFUSED', 'SESSION_ENDED']);
        strict_1.default.equal(abandonedRow?.generation_id, null, 'a refusal known before staging was asked only after staging');
        strict_1.default.deepEqual(await generationsFor(abandoned.releaseId), []);
        await signInAgain();
        const next = await drafted(field('Next item note', 'entity.item'));
        await request(next.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED'], 'a different field was refused after another request was refused');
        await goesLive(next.patchId);
        // 2. A field waits for a decision; a new platform release that adds
        // storage is deployed and its worker drafts and stages the upgrade.
        // Unchanged code (measured in this lane): the upgrade's own storage
        // preparation was refused CATALOG_DRIFT (its plan does not account for
        // the waiting field's prepared columns), nothing was staged, and the
        // owner read that catalog sentence. Now the competing plan check is
        // asked before staging and the owner reads the plain reason; the
        // waiting field is approved and goes live.
        const waiting = await drafted(field('Waiting party note', 'entity.party'));
        await request(waiting.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED']);
        const authored = JSON.parse(await (0, promises_1.readFile)('apps/web/release/app.authored.json', 'utf8'));
        const nextRelease = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Upgraded stock code', false, undefined, (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), false, true, {
            ...authored,
            package: {
                ...authored.package,
                version: '1.0.1',
            },
        });
        const booted = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            authenticateRequest: async () => null,
            compiledApplication: nextRelease.envelope,
            customization: {
                acknowledgement: nextRelease.acknowledgement,
                firstPartyAuthored: nextRelease.authored,
            },
            databaseUrl: review.databaseUrl('postgres'),
            tenantSlug: 'staff-browser',
            migrationsDirectory: 'db/migrations',
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
        });
        const upgrade = booted.customizationUpgrade;
        await booted.close();
        strict_1.default.ok(upgrade?.status === 'drafted', JSON.stringify(upgrade));
        const candidate = (await pool.query(`SELECT candidate_release_id::text AS candidate FROM platform.customization_upgrades
            WHERE tenant_id=$1 AND environment_id=$2 AND upgrade_id=$3`, [tenantId, environmentId, upgrade.upgradeId])).rows[0].candidate;
        const staged = [];
        await review.activations({
            release: {
                authored: nextRelease.authored,
                compiled: nextRelease.envelope,
                acknowledgement: nextRelease.acknowledgement,
            },
            staging: new Map(),
            staged,
        });
        strict_1.default.deepEqual(staged.map((row) => [row.status, row.code]), [['refused', 'CUSTOMIZE_DRAFT_STALE']], JSON.stringify(staged));
        strict_1.default.deepEqual(await generationsFor(candidate), [], 'an upgrade staged its storage beside a waiting field');
        await goesLive(waiting.patchId);
        // 3. STORAGE-RETIRE-1's case (ruling 3). A refusal that can only land
        // after staging: the author signs out while the worker stages. The
        // column stays, and since STORAGE-RETIRE-1 it no longer blocks.
        const raced = await drafted(field('Raced location note', 'entity.location'));
        await request(raced.patchId);
        const racedHandle = handle;
        const opened = await (0, staff_publisher_js_1.openStaffPublisher)(review.databaseUrl('postgres'), realm, review.verifier, await (0, staff_publisher_js_1.readStaffRelease)('apps/web/release/app.authored.json', 'apps/web/release/app.compiled'), { seams: { afterReviewStorageStaged: () => signOut(racedHandle) } });
        try {
            strict_1.default.deepEqual((await opened.publisher.prepareRequestedReviews()).map((outcome) => outcome.status === 'REFUSED' ? outcome.code : outcome.status), ['SESSION_ENDED']);
        }
        finally {
            await opened.close();
        }
        // The next pass retires the generation; its column stays in the table.
        strict_1.default.deepEqual(await pass(), []);
        strict_1.default.deepEqual(await generationsFor(raced.releaseId), ['EXPIRED']);
        await signInAgain();
        const blocked = await drafted(field('Blocked item note', 'entity.item'));
        await request(blocked.patchId);
        // BATCH-248A: with STORAGE-RETIRE-1 merged the storage checker accounts
        // for the expired generation's column, so the different field is
        // prepared and goes live; the raced field, drafted again on the new
        // base, reuses its inert column and goes live too.
        strict_1.default.deepEqual(await pass(), ['PREPARED'], 'an expired generation’s column still blocks a different storage change (STORAGE-RETIRE-1)');
        await goesLive(blocked.patchId);
        const racedAgain = await drafted(field('Raced location note', 'entity.location'));
        await request(racedAgain.patchId);
        strict_1.default.deepEqual(await pass(), ['PREPARED'], 'the raced field did not reuse its inert column');
        await goesLive(racedAgain.patchId);
        // 4. Orchestrator ruling 4: the ERP drafting service as staff-main
        // opens it with STAFF_ERP_DRAFTING=no-storage (explicit since
        // STORAGE-ON-1; the default sends every change).
        const releaseFiles = await (0, staff_publisher_js_1.readStaffRelease)('apps/web/release/app.authored.json', 'apps/web/release/app.compiled');
        const noStorage = await (0, staff_drafting_js_1.openStaffDraftingService)(review.databaseUrl('north_star_runtime'), realm, releaseFiles, { storageReviews: false });
        try {
            const stored = await drafted(field('Held vendor note', 'entity.party'));
            await strict_1.default.rejects(noStorage.drafting.requestStaffReview(stored.patchId, owner, await base()), (error) => error.code === 'CUSTOMIZE_STORAGE_REVIEWS_OFF' &&
                error.message === customization_service_js_1.STAFF_STORAGE_REVIEWS_OFF, 'a change that adds storage was sent for review with storage reviews off');
            const role = await drafted({
                kind: 'saveStaffRole',
                role: {
                    roleKey: 'storage-off-role',
                    label: 'storage off role',
                    applicationPermissions: [
                        ns + 'permission.inventory_transaction_read',
                    ],
                },
            });
            strict_1.default.equal((await noStorage.drafting.requestStaffReview(role.patchId, owner, await base())).status, 'requested', 'a staff role was not sent with storage reviews off');
        }
        finally {
            await noStorage.close();
        }
    }, { drafts: true });
});
// STAFF-APPROVAL-MERGE-1 (review r2 R4), one press on a fixture configured as
// `staff erp` with STAFF_ERP_DRAFTING=no-storage. Before the fix
// the field screen offered "Send for review" after a save, and the press
// ended in an error page without the sentence (measured: 403 "Access denied",
// as the record says; the r2 read expected the generic "could not be opened"
// page, which this test also refuses).
// Now the button is not offered for a change that adds storage (the sentence
// stands in its place), and an old or forged press reads the same sentence on
// the normal page. Nothing is sent either way.
(0, node_test_1.default)('with storage reviews off by default, a new field is not offered for review and an old press reads why on the normal page', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const review = f.review;
        strict_1.default.ok(review);
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        const visit = (0, staff_preview_client_js_1.transport)(f, handle);
        const { builder } = (0, staff_builder_preview_js_1.previewPaths)(f);
        const field = (html, name) => {
            const value = new RegExp(`name="${name}" value="([^"]+)"`, 'u').exec(html)?.[1];
            strict_1.default.ok(value, 'the page offers no ' + name);
            return value;
        };
        const save = async (label) => {
            const opened = await visit(builder);
            strict_1.default.equal(opened.status, 200);
            const form = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: field(opened.html, 'previewBase'),
                previewLabel: label,
            });
            const previewed = await visit(builder, form);
            strict_1.default.equal(previewed.status, 200);
            form.set('previewSave', field(previewed.html, 'previewSave'));
            const saved = await visit(builder, form);
            strict_1.default.equal(saved.status, 200, 'the field was not saved');
            strict_1.default.match(saved.html, /Draft saved for review/u);
            return { form, html: saved.html };
        };
        const requests = async () => Number((await f.pool.query('SELECT count(*) AS n FROM platform.staff_customize_review_requests')).rows[0].n);
        const held = await save('Held dock note');
        strict_1.default.doesNotMatch(held.html, /name="previewReview"|>Send for review</u, 'a change that adds storage was offered for review with storage reviews off');
        strict_1.default.ok(held.html.includes('data-review-withheld>' + customization_service_js_1.STAFF_STORAGE_REVIEWS_OFF), 'the author was not told why the change is not offered for review');
        // An old page (rendered before storage reviews were turned off) still
        // carries a signed review token; its press is refused with the sentence.
        review.offerWithheldReviews = true;
        const old = await save('Old dock note');
        review.offerWithheldReviews = false;
        const press = new URLSearchParams(old.form);
        press.delete('previewSave');
        press.set('previewReview', field(old.html, 'previewReview'));
        const pressed = await visit(builder, press);
        strict_1.default.doesNotMatch(pressed.html, /could not be opened/u, 'an old Send for review press ended in the generic error page');
        strict_1.default.equal(pressed.status, 409);
        strict_1.default.match(pressed.html, /<h2>Not sent for review<\/h2>/u);
        strict_1.default.ok(pressed.html.includes('<p>' + customization_service_js_1.STAFF_STORAGE_REVIEWS_OFF + '</p>'), 'the refused press did not show the storage reviews sentence');
        strict_1.default.equal(await requests(), 0, 'a refused press sent a request');
    }, { drafts: true, storageReviews: false });
});
