"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-composed-advancement
require("../helpers/use-orders-design.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const node_crypto_1 = require("node:crypto");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const node_test_1 = __importDefault(require("node:test"));
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_builder_preview_js_1 = require("../helpers/staff-builder-preview.js");
const write_fence_race_js_1 = require("../helpers/write-fence-race.js");
async function insertEquivalentPatch(f, actor, patchId) {
    const { pool, review, realm: { tenantId, environmentId }, } = f;
    strict_1.default.ok(review);
    // A caller of the database proposal function can still insert an
    // equivalent payload without passing the serialized service writer.
    const proposal = (await pool.query(`SELECT to_jsonb(p) || jsonb_build_object('payload',alternate.bytes,
               'payload_digest',encode(sha256(alternate.bytes),'hex')) AS raw
           FROM platform.customization_patches p
           CROSS JOIN LATERAL (SELECT convert_to(jsonb_set(convert_from(p.payload,'UTF8')::jsonb,
             '{field,required}', 'false')::text,'UTF8') AS bytes) alternate
          WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`, [tenantId, environmentId, patchId])).rows[0].raw;
    const alternateId = await (0, request_context_js_1.withTrustedRequestTransaction)(review.runtime, actor, (client) => (0, request_context_js_1.recordStaffCustomizationProposal)(client, actor, proposal));
    strict_1.default.ok(alternateId && alternateId !== patchId);
    return alternateId;
}
// Compare actual physical row identities and versions, including changed rows
// whose values were put back. Exclude authentication activity and read audit.
(0, node_test_1.default)('staff field preview requires a live environment author and a readable record and leaves no stored changes', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { pool, realm } = f;
        const session = await (0, staff_preview_client_js_1.ownerSession)(f);
        await (0, staff_builder_preview_js_1.withoutSeatAuthor)(f);
        const visit = (0, staff_preview_client_js_1.transport)(f, session);
        const { record, builder } = (0, staff_builder_preview_js_1.previewPaths)(f);
        const denied = async (path, reason) => {
            const page = await visit(path);
            strict_1.default.equal(page.status, 404, reason);
            strict_1.default.doesNotMatch(page.html, /previewBase|North depot/u);
        };
        const ordinary = await visit(record);
        strict_1.default.equal(ordinary.status, 200, 'staff owner could not read the test record');
        strict_1.default.match(ordinary.html, /North depot/u);
        strict_1.default.doesNotMatch(ordinary.html, /location_detail_preview/u, 'non-author was offered the preview');
        await denied(builder, 'non-author opened the preview');
        const grant = await (0, staff_builder_preview_js_1.grantPreview)(f, f.company);
        await denied(builder, 'company grant opened the preview');
        strict_1.default.equal((await grant.widen()).rowCount, 1);
        const allowed = await visit(record);
        strict_1.default.match(allowed.html, /location_detail_preview/u);
        const before = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        const opened = await visit(builder);
        strict_1.default.equal(opened.status, 200, 'authorized staff could not open the builder');
        strict_1.default.match(opened.html, /North depot/u);
        const base = opened.html.match(/name="previewBase" value="([a-f0-9]{64})"/u)?.[1];
        strict_1.default.ok(base);
        const form = (label = 'Dock instructions', baseValue = base) => new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(session),
            previewBase: baseValue,
            previewLabel: label,
        });
        const preview = await visit(builder, form());
        strict_1.default.equal(preview.status, 200, 'staff preview was not accepted');
        strict_1.default.match(preview.html, /Add Dock instructions as optional text/u);
        strict_1.default.doesNotMatch(preview.html, /desired_state|customize_author|app_package_revision_id/u);
        strict_1.default.deepEqual(new Set([opened.instance, preview.instance]), new Set(['0', '1']));
        for (const [type, description] of [
            ['text', 'text'],
            ['number', 'whole number'],
            ['date', 'date'],
            ['yesNo', 'yes or no'],
        ]) {
            const typed = form();
            typed.set('previewType', type);
            const result = await visit(builder, typed);
            strict_1.default.equal(result.status, 200, 'staff preview refused ' + type);
            strict_1.default.ok(result.html.includes('Add Dock instructions as optional ' + description + ' on '), 'preview lost the selected type ' + type);
        }
        const escaped = await visit(builder, form('Dock <west>'));
        strict_1.default.equal(escaped.status, 200);
        strict_1.default.match(escaped.html, /Dock &lt;west&gt;/u);
        strict_1.default.doesNotMatch(escaped.html, /Dock <west>/u);
        const conflict = await visit(builder, form('Location name'));
        strict_1.default.equal(conflict.status, 422, 'the builder proposed an existing field');
        const invalid = await visit(builder, form('  '));
        strict_1.default.equal(invalid.status, 422);
        strict_1.default.match(invalid.html, /Choose a different field name/u);
        const stale = await visit(builder, form('Dock instructions', '0'.repeat(64)));
        strict_1.default.equal(stale.status, 409, 'a stale preview was offered');
        strict_1.default.doesNotMatch(stale.html, /Dock instructions/u);
        const noCsrf = form();
        noCsrf.delete('_csrf');
        const duplicate = form();
        duplicate.append('previewLabel', 'Other');
        const duplicateType = form();
        duplicateType.append('previewType', 'date');
        duplicateType.append('previewType', 'number');
        const unsupported = form();
        unsupported.set('previewType', 'currency');
        const unknown = form();
        unknown.set('previewType', 'other');
        const mixed = form();
        mixed.append('intent', 'archive');
        const mixedType = form();
        mixedType.set('previewType', 'yesNo');
        mixedType.set('intent', 'archive');
        const spoofed = form();
        spoofed.append('principalId', (0, node_crypto_1.randomUUID)());
        for (const response of [
            await visit(builder, noCsrf),
            await visit(builder, form(), { origin: 'null' }),
            await visit(builder, duplicateType),
            await visit(builder, unsupported),
            await visit(builder, unknown),
            await visit(builder, mixedType),
            await visit(builder, duplicate),
            await visit(builder, mixed),
            await visit(builder, spoofed),
            await visit(builder, form(), { 'x-rain-fragment': '1' }),
            await visit(builder, form(), {
                origin: realm.identityOrigin,
                'sec-fetch-site': 'cross-site',
            }),
            await visit(builder, form(), { 'x-tenant-id': (0, node_crypto_1.randomUUID)() }),
            await visit(builder + '&tenant_id=' + (0, node_crypto_1.randomUUID)(), form()),
            await visit(record, form()),
            await visit(builder + '&record=' + (0, node_crypto_1.randomUUID)(), form()),
        ]) {
            strict_1.default.ok([400, 403, 404].includes(response.status), 'malformed staff preview passed ' + response.status);
            strict_1.default.doesNotMatch(response.html, /Dock instructions/u);
        }
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), before, 'preview changed persistent business, grant or release rows');
        // A genuine query waits for the location table with a snapshot already
        // open. Revoke the author grant before the record read can return.
        await (0, write_fence_race_js_1.holding)(pool, (c) => c.query('LOCK TABLE north_star_module.' +
            f.locationTable +
            ' IN ACCESS EXCLUSIVE MODE'), async (release) => {
            const pending = (0, write_fence_race_js_1.settle)(visit(builder, form()));
            strict_1.default.ok(await (0, write_fence_race_js_1.waiters)(pool, 1, pending), 'the record read never reached the barrier');
            const locked = await pool.query("SELECT FROM pg_locks WHERE relation=$1::regclass AND mode='AccessShareLock' AND NOT granted", ['north_star_module.' + f.locationTable]);
            strict_1.default.equal(locked.rowCount, 1, 'wrong lock at preview barrier');
            strict_1.default.equal((await grant.revoke()).rowCount, 1);
            await release();
            const response = await pending;
            strict_1.default.ok(response.ok);
            strict_1.default.ok([403, 404, 409].includes(response.value.status), 'revoked preview escaped the snapshot');
            strict_1.default.doesNotMatch(response.value.html, /Dock instructions/u);
        });
        await denied(builder, 'revoked author could still preview');
        const restored = await pool.query(`UPDATE platform.current_policy_permission_grants AS g SET revoked_at=NULL
         FROM platform.current_policy_roles AS r
         WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='preview-author'`, [realm.tenantId, realm.environmentId]);
        strict_1.default.equal(restored.rowCount, 1);
        strict_1.default.equal((await visit(builder)).status, 200);
        strict_1.default.equal((await visit(builder, form())).status, 409, 'an obsolete policy revision passed the preview guard');
        const removed = await pool.query(`UPDATE platform.current_policy_permission_grants AS g SET revoked_at=now()
         FROM platform.current_policy_roles AS r
         WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
           AND g.permission_id='northstar.app:permission.location_read'`, [realm.tenantId, realm.environmentId]);
        strict_1.default.equal(removed.rowCount, 1);
        const noRead = await visit(builder);
        strict_1.default.ok([403, 404].includes(noRead.status), 'author access bypassed the record read');
        strict_1.default.doesNotMatch(noRead.html, /previewBase|North depot/u);
    });
});
(0, node_test_1.default)('staff save records exactly the reviewed field once across hosts without publishing', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { pool, realm } = f;
        const session = await (0, staff_preview_client_js_1.ownerSession)(f);
        const visit = (0, staff_preview_client_js_1.transport)(f, session);
        const { builder, record } = (0, staff_builder_preview_js_1.previewPaths)(f);
        const grant = await (0, staff_builder_preview_js_1.grantPreview)(f);
        const label = 'Dock instructions';
        const preview = async () => {
            const opened = await visit(builder);
            strict_1.default.equal(opened.status, 200);
            strict_1.default.doesNotMatch(opened.html, /name="previewSave"/u);
            const base = opened.html.match(/name="previewBase" value="([a-f0-9]{64})"/u)?.[1];
            strict_1.default.ok(base);
            const form = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(session),
                previewBase: base,
                previewLabel: label,
            });
            const reviewed = await visit(builder, form);
            strict_1.default.equal(reviewed.status, 200);
            strict_1.default.match(reviewed.html, /Add Dock instructions as optional text/u);
            const token = reviewed.html.match(/name="previewSave" value="([a-f0-9]{64})"/u)?.[1];
            strict_1.default.ok(token, 'staff preview did not offer a signed save');
            form.set('previewSave', token);
            return { form, token, instance: reviewed.instance };
        };
        const before = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        const first = await preview();
        const tampered = new URLSearchParams(first.form);
        tampered.set('previewSave', (first.token[0] === '0' ? '1' : '0') + first.token.slice(1));
        const bad = await visit(builder, tampered);
        strict_1.default.equal(bad.status, 409, 'tampered save token accepted');
        const altered = new URLSearchParams(first.form);
        altered.set('previewLabel', 'Different field');
        strict_1.default.equal((await visit(builder, altered)).status, 409, 'changed field accepted with the original save token');
        const changedType = new URLSearchParams(first.form);
        changedType.set('previewType', 'date');
        strict_1.default.equal((await visit(builder, changedType)).status, 409, 'save accepted a changed field type');
        const noCsrf = new URLSearchParams(first.form);
        noCsrf.delete('_csrf');
        const duplicate = new URLSearchParams(first.form);
        duplicate.append('previewSave', first.token);
        const forged = new URLSearchParams(first.form);
        forged.set('entity', 'northstar.app:entity.party');
        for (const response of [
            await visit(builder, noCsrf),
            await visit(builder, duplicate),
            await visit(builder, forged),
            await visit(builder, first.form, { 'x-rain-fragment': '1' }),
            await visit(record, first.form),
        ]) {
            strict_1.default.ok([400, 403, 404, 409].includes(response.status), 'untrusted save reached the writer');
        }
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), before, 'preview or refused save wrote a proposal');
        strict_1.default.equal((await grant.revoke()).rowCount, 1);
        const revoked = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        strict_1.default.ok([403, 404, 409].includes((await visit(builder, first.form)).status), 'revoked author saved a preview');
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), revoked, 'revoked save changed persistent rows');
        const restored = await pool.query(`UPDATE platform.current_policy_permission_grants AS g SET revoked_at=NULL
         FROM platform.current_policy_roles AS r
         WHERE r.role_id=g.role_id AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='preview-author'`, [realm.tenantId, realm.environmentId]);
        strict_1.default.equal(restored.rowCount, 1);
        const original = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        strict_1.default.equal((await visit(builder, first.form)).status, 409, 'an old preview survived grant rotation');
        const current = await preview();
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), original, 'preview saved a draft without explicit submission');
        const saved = await visit(builder, current.form);
        strict_1.default.equal(saved.status, 200, 'staff proposal was not saved');
        strict_1.default.match(saved.html, /Draft saved for review/u);
        strict_1.default.match(saved.html, /Nothing has been published/u);
        strict_1.default.doesNotMatch(saved.html, /name="previewSave"/u);
        const once = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        const retry = await visit(builder, current.form);
        strict_1.default.equal(retry.status, 200);
        strict_1.default.match(retry.html, /Draft already saved/u);
        strict_1.default.notEqual(saved.instance, current.instance, 'save stayed on the preview host');
        strict_1.default.notEqual(retry.instance, saved.instance, 'retry stayed on the saving host');
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), once, 'retry rewrote the proposal');
        for (const [table, rows] of Object.entries(original)) {
            if ([
                'platform.customization_patches',
                'platform.app_package_revisions',
                'platform.tenant_releases',
            ].includes(table))
                continue;
            strict_1.default.deepEqual(once[table], rows, 'saving changed ' + table);
        }
        strict_1.default.equal(once['platform.customization_patches'].length, 1);
        const savedPatch = await pool.query(`SELECT patch.channel, convert_from(patch.payload, 'UTF8')::jsonb AS payload,
              patch.authored_by = staff.principal_id AS by_session,
              patch.parent_revision_id = live.app_package_revision_id AS on_current,
              patch.resulting_release_id <> live.release_id AS separate_release,
              field->>'presence' AS presence, field->'fieldType'->>'kind' AS field_type
         FROM platform.customization_patches patch
         JOIN platform.staff_sessions staff USING (tenant_id, environment_id)
         JOIN platform.active_release_pointers pointer USING (tenant_id, environment_id)
         JOIN platform.tenant_releases live
           ON live.tenant_id=pointer.tenant_id AND live.environment_id=pointer.environment_id
          AND live.release_id=pointer.release_id
         JOIN platform.app_package_revisions revision
           ON revision.tenant_id=patch.tenant_id AND revision.revision_id=patch.resulting_revision_id
         CROSS JOIN LATERAL jsonb_array_elements(convert_from(revision.desired_state, 'UTF8')::jsonb->'fields') field
        WHERE patch.tenant_id=$1 AND patch.environment_id=$2 AND staff.application_digest=$3
          AND field->>'label'=$4 AND field->'entity'->>'targetId'='northstar.app:entity.location'`, [realm.tenantId, realm.environmentId, (0, staff_protocol_js_1.digest)(session), label]);
        strict_1.default.deepEqual(savedPatch.rows, [
            {
                channel: 'visualBuilder',
                payload: {
                    kind: 'addField',
                    entity: 'northstar.app:entity.location',
                    field: { type: 'text', label },
                    screens: 'record',
                },
                by_session: true,
                on_current: true,
                separate_release: true,
                presence: 'optional',
                field_type: 'textFieldType',
            },
        ]);
        const live = await visit(record);
        strict_1.default.equal(live.status, 200);
        strict_1.default.match(live.html, /North depot/u);
        strict_1.default.doesNotMatch(live.html, /Dock instructions/u, 'the draft appeared on the live record');
        // Preparing a human review is a separate command. Its caller must
        // own the proposal, even when another author has the same grant.
        const review = f.review;
        strict_1.default.ok(review);
        const draft = review.saved();
        strict_1.default.ok(draft);
        const { tenantId, environmentId } = realm;
        const enter = (handle) => (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId,
            environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const other = (0, node_crypto_1.randomUUID)();
        await pool.query("INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Other author','attended','active')", [tenantId, environmentId, other, (0, node_crypto_1.randomBytes)(32)]);
        const joined = await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         SELECT tenant_id,environment_id,role_id,gen_random_uuid(),$3
           FROM platform.current_policy_roles WHERE tenant_id=$1 AND environment_id=$2 AND role_key='preview-author'`, [tenantId, environmentId, other]);
        strict_1.default.equal(joined.rowCount, 1);
        const otherActor = await enter(await (0, staff_preview_client_js_1.sessionFor)(f, other));
        const actor = await enter(session);
        const base = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor);
        strict_1.default.ok(base);
        const beforeReview = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        // Verification creates and archives probe records in the same tables.
        // Keep every original physical version, including already archived rows.
        // Only new, archived probes may remain after verification returns.
        const locations = async () => (await pool.query(`SELECT record_id, archived_at IS NOT NULL AS archived, xmin::text, ctid::text
           FROM north_star_module.${f.locationTable}
          WHERE tenant_id=$1 AND environment_id=$2 ORDER BY record_id`, [tenantId, environmentId])).rows;
        const originalLocations = await locations();
        const originalIds = new Set(originalLocations.map((row) => row.record_id));
        strict_1.default.ok(originalLocations.some((row) => row.record_id === f.locationId && !row.archived));
        const wrongAuthor = () => strict_1.default.rejects(review.prepare(draft.patchId, otherActor, base), {
            code: 'CUSTOMIZE_CHANGE_NOT_FOUND',
        }, 'another author submitted the field');
        const stale = async () => {
            for (const generation of [
                { ...base, pointerId: (0, node_crypto_1.randomUUID)() },
                { ...base, releaseId: (0, node_crypto_1.randomUUID)() },
                { ...base, fence: base.fence - 1 },
            ]) {
                await strict_1.default.rejects(review.prepare(draft.patchId, actor, generation), { code: 'CUSTOMIZE_DRAFT_STALE' }, 'a stale release reached review');
            }
        };
        await wrongAuthor();
        await stale();
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), beforeReview, 'refused preparation wrote rows');
        const prepare = () => review.prepare(draft.patchId, actor, base);
        const prepared = await prepare();
        strict_1.default.equal(prepared.status, 'prepared');
        const terms = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS review
         FROM platform.release_activation_preparations
         WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3`, [tenantId, environmentId, draft.releaseId]);
        strict_1.default.equal(terms.rowCount, 1);
        const persisted = terms.rows[0].review;
        strict_1.default.ok(persisted);
        strict_1.default.equal(persisted.preparation, prepared.preparationId);
        strict_1.default.equal(persisted.candidate, draft.releaseId);
        strict_1.default.equal(persisted.root, draft.releaseRoot);
        strict_1.default.equal(persisted.source, base.releaseId);
        strict_1.default.equal(persisted.pointer, base.pointerId);
        strict_1.default.equal(persisted.fence, String(base.fence));
        strict_1.default.equal(persisted.diff, draft.renderedDiff);
        strict_1.default.equal(persisted.diffDigest, draft.canonicalDiffDigest);
        strict_1.default.equal(persisted.renderedDiffDigest, draft.renderedDigest);
        strict_1.default.equal(persisted.patches.length, 1);
        strict_1.default.equal(persisted.patches[0].patch, draft.patchId);
        strict_1.default.equal(persisted.patches[0].author, actor.principalId);
        strict_1.default.deepEqual(persisted.patches[0].change, savedPatch.rows[0].payload);
        const pending = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        const afterLocations = await locations();
        strict_1.default.deepEqual(afterLocations.filter((row) => originalIds.has(row.record_id) || !row.archived), originalLocations, 'preparing a review changed live locations');
        for (const table of [
            'platform.customization_patches',
            'platform.release_activation_attempts',
            'platform.release_approvals',
            'platform.release_activation_history',
            'platform.active_release_pointers',
        ])
            strict_1.default.deepEqual(pending[table], beforeReview[table], 'preparing a review changed ' + table);
        await wrongAuthor();
        await stale();
        strict_1.default.deepEqual(await prepare(), prepared);
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), pending, 'review retry wrote rows');
        // A different payload can produce the same compiled release. Its
        // author must not join the already submitted staff decision terms.
        const alias = await review.draft({
            ...savedPatch.rows[0].payload,
            field: { type: 'text', label, required: false },
        }, otherActor, base);
        strict_1.default.equal(alias.status, 'refused', 'a second author joined a submitted release');
        strict_1.default.equal(alias.code, 'CUSTOMIZE_RELEASE_REVISION_CONFLICT');
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), pending, 'an alias changed the submitted decision');
        const termsFor = [tenantId, environmentId, prepared.preparationId];
        const readTerms = `SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS review,
                north_star_internal.staff_release_terms($1,$2,$3,'release') AS ordinary`;
        // Even a valid upgrade for this same release must not take over an
        // existing field decision. Roll it back to probe aliases independently.
        const probe = await pool.connect();
        try {
            await probe.query('BEGIN');
            const inserted = await probe.query(`INSERT INTO platform.customization_upgrades
             (tenant_id,environment_id,upgrade_id,source_release_id,base_release_id,candidate_release_id,
              candidate_revision_id,payload,payload_digest,authored_by,compiler_acknowledgement)
           SELECT p.tenant_id,p.environment_id,gen_random_uuid(),$4,$4,p.resulting_release_id,
                  p.resulting_revision_id,v.payload,encode(sha256(v.payload),'hex'),p.authored_by,p.compiler_acknowledgement
             FROM platform.customization_patches p
             CROSS JOIN LATERAL (SELECT convert_to(jsonb_build_object(
               'version','northstar.customization-upgrade/v1','sourceReleaseId',$4::uuid,'baseReleaseId',$4::uuid,
               'candidateReleaseId',p.resulting_release_id,'candidateRevisionId',p.resulting_revision_id,
               'patchIds',jsonb_build_array(p.patch_id))::text,'UTF8') AS payload) v
            WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.patch_id=$3`, [tenantId, environmentId, draft.patchId, base.releaseId]);
            strict_1.default.equal(inserted.rowCount, 1);
            const changed = (await probe.query(readTerms, termsFor)).rows[0];
            strict_1.default.equal(changed.review, null, 'a later upgrade took over a submitted field');
            strict_1.default.equal(changed.ordinary, null);
        }
        finally {
            await probe.query('ROLLBACK');
            probe.release();
        }
        strict_1.default.deepEqual((await pool.query(readTerms, termsFor)).rows[0].review, persisted);
        await insertEquivalentPatch(f, otherActor, draft.patchId);
        const ambiguous = await pool.query(readTerms, termsFor);
        strict_1.default.equal(ambiguous.rows[0].review, null, 'a direct SQL alias joined the decision');
        strict_1.default.equal(ambiguous.rows[0].ordinary, null);
        await strict_1.default.rejects(prepare(), { code: 'CUSTOMIZE_CHANGE_NOT_FOUND' });
        strict_1.default.equal((await grant.revoke()).rowCount, 1);
        const afterRevoke = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        await strict_1.default.rejects(prepare(), /customization author grant required/);
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), afterRevoke, 'revoked retry wrote rows');
    }, { drafts: true });
});
function locationText(label) {
    return {
        kind: 'addField',
        entity: 'northstar.app:entity.location',
        screens: 'record',
        field: { type: 'text', label },
    };
}
// Row snapshots alone miss a second staging attempt that rolls back on
// catalog drift. A sequence in the disposable database survives rollback.
async function observeStaging({ pool }) {
    await pool.query(`
    CREATE SEQUENCE north_star_internal.staging_attempts;
    CREATE FUNCTION north_star_internal.observe_staging() RETURNS trigger LANGUAGE plpgsql
      SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
      BEGIN PERFORM nextval('north_star_internal.staging_attempts'); RETURN NEW; END $$;
    CREATE TRIGGER observe_staging BEFORE INSERT ON north_star_internal.module_storage_generations
      FOR EACH ROW EXECUTE FUNCTION north_star_internal.observe_staging()`);
    return async (attempts = 1) => strict_1.default.deepEqual((await pool.query('SELECT is_called, last_value::int FROM north_star_internal.staging_attempts')).rows, [{ is_called: true, last_value: attempts }], `expected ${attempts} storage staging attempt(s)`);
}
(0, node_test_1.default)('a cut after staging cannot leave a staff decision or duplicate a generation', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { pool, realm, review } = f;
        strict_1.default.ok(review);
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        await (0, staff_builder_preview_js_1.grantPreview)(f);
        const actor = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId: realm.tenantId,
            environmentId: realm.environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const base = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor);
        strict_1.default.ok(base);
        // The proposal writer also serves other tools. A valid change set
        // owned by this author is insufficient to use the Builder review path.
        const unrelated = await review.draft({
            kind: 'changeSet',
            patches: [locationText('Contact note'), locationText('Pickup note')],
        }, actor, base);
        strict_1.default.equal(unrelated.status, 'drafted');
        const beforeUnrelated = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        await strict_1.default.rejects(review.prepare(unrelated.patchId, actor, base), { code: 'CUSTOMIZE_CHANGE_NOT_FOUND' }, 'unrelated change set reached review');
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), beforeUnrelated, 'unrelated draft staged storage');
        // Force a real interruption after committed storage preparation. The
        // final transaction rolls back its receipt and preparation together.
        const next = await review.draft(locationText('Second delivery note'), actor, base);
        strict_1.default.equal(next.status, 'drafted');
        const other = await review.draft(locationText('Dispatch note'), actor, base);
        strict_1.default.equal(other.status, 'drafted');
        strict_1.default.notEqual(other.releaseId, next.releaseId);
        const submitNext = () => review.prepare(next.patchId, actor, base);
        const assertStagedOnce = await observeStaging(f);
        const beforeCut = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        await pool.query(`
        CREATE FUNCTION north_star_internal.stop_test_review() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN RAISE EXCEPTION 'test cut after storage'; END $$;
        CREATE TRIGGER stop_test_review BEFORE INSERT ON platform.release_activation_preparations
          FOR EACH ROW EXECUTE FUNCTION north_star_internal.stop_test_review()`);
        try {
            // STAFF-DRAFTS-1: the cut is inside the staff worker's pass; the
            // request stays requested and nothing became visible to reviewers.
            await strict_1.default.rejects(submitNext(), /did not prepare the review: REQUESTED/);
        }
        finally {
            await pool.query('DROP TRIGGER stop_test_review ON platform.release_activation_preparations');
        }
        const cut = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        const generations = 'north_star_internal.module_storage_generations';
        strict_1.default.equal(cut[generations].length, beforeCut[generations].length + 1);
        for (const table of [
            'platform.transition_preparation_receipts',
            'platform.release_activation_preparations',
            'platform.release_approvals',
            'platform.release_activation_attempts',
            'platform.active_release_pointers',
        ])
            strict_1.default.deepEqual(cut[table], beforeCut[table], table + ' changed across a failed submission');
        // STAFF-DRAFTS-1 (review R5): the next worker pass retires the storage
        // the cut pass staged and prepares that request again; a different
        // field cannot stage storage while that review is pending.
        await strict_1.default.rejects(review.prepare(other.patchId, actor, base), /ANOTHER_REVIEW_PENDING/, 'a different field staged over a pending generation');
        strict_1.default.deepEqual((await pool.query(`SELECT state FROM north_star_internal.module_storage_generations
              WHERE target_release_id=$1 ORDER BY created_at`, [next.releaseId])).rows.map((row) => row.state), ['EXPIRED', 'PREPARED'], 'an interrupted generation was kept or staging was repeated over it');
        strict_1.default.equal((await submitNext()).status, 'prepared');
        // The cut pass and its one retry staged; the other field never did.
        await assertStagedOnce(2);
        strict_1.default.equal((await pool.query('SELECT count(*)::int AS n FROM north_star_internal.module_storage_generations WHERE target_release_id=$1', [other.releaseId])).rows[0].n, 0, 'a different field staged over a pending generation');
    }, { drafts: true });
});
(0, node_test_1.default)('a separate passkey reviewer approves one pending field and activation changes the signed-in record', () => publishStaffField('uninterrupted'));
(0, node_test_1.default)('the approved field resumes after storage commits and before the verifier swaps releases', () => publishStaffField('interrupted'));
async function publishLinkedDocument(f, handle, author, withCost) {
    const { pool, realm, review } = f;
    strict_1.default.ok(review);
    const { builder, record } = (0, staff_builder_preview_js_1.previewPaths)(f);
    const visit = (0, staff_preview_client_js_1.transport)(f, handle);
    const itemId = await (0, staff_preview_client_js_1.createMaterial)(f, handle);
    const item = 'northstar.app:entity.item';
    const offersItem = (html) => html
        .match(/<select name="previewLink">([\s\S]*?)<\/select>/u)?.[1]
        ?.includes('value="' + item + '"') ?? false;
    const itemRead = async (enabled) => {
        const result = await pool.query(`UPDATE platform.current_policy_permission_grants AS g
         SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
         FROM platform.current_policy_roles AS r
        WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
          AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
          AND g.permission_id='northstar.app:permission.item_read'`, [realm.tenantId, realm.environmentId, enabled]);
        strict_1.default.equal(result.rowCount, 1);
    };
    // Read a new preview base after each permission change. A stale base would
    // hide whether the Builder checked the target at all.
    await itemRead(false);
    const denied = await visit(builder);
    strict_1.default.equal(denied.status, 200);
    strict_1.default.ok(!offersItem(denied.html), 'unreadable Item was offered');
    const form = new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        previewBase: (0, staff_preview_client_js_1.field)(denied.html, 'previewBase'),
        previewLabel: 'Work log',
        previewLink: item,
        previewLinkLabel: 'Material',
        previewLines: 'Entries',
        previewValue: 'Units',
        previewColumn1: 'Resource',
        previewFormat1: 'code',
        previewColumn2: 'Measure',
        previewFormat2: 'shortCode',
        previewColumn3: 'Amount',
        previewFormat3: 'exactDecimal',
        previewType: 'number',
    });
    const unavailable = await visit(builder, form);
    strict_1.default.equal(unavailable.status, 422, 'accepted a link to an unreadable record type');
    strict_1.default.doesNotMatch(unavailable.html, /name="previewSave"/u);
    await itemRead(true);
    const opened = await visit(builder);
    strict_1.default.equal(opened.status, 200);
    strict_1.default.ok(offersItem(opened.html), 'readable Item not offered as a line reference');
    form.set('previewBase', (0, staff_preview_client_js_1.field)(opened.html, 'previewBase'));
    const before = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
    // An unsupported value reaches form validation. Unknown keys fail
    // earlier, when the signed-in transport checks the form allowlist.
    for (const [key, value, status] of [
        ['previewFormat1', 'number', 400],
        ['previewColumn4', 'Extra', 403],
    ]) {
        const invalid = new URLSearchParams(form);
        invalid.set(key, value);
        strict_1.default.equal((await visit(builder, invalid)).status, status, 'unoffered line option reached the Builder: ' + key);
    }
    const incomplete = new URLSearchParams(form);
    incomplete.delete('previewFormat2');
    strict_1.default.equal((await visit(builder, incomplete)).status, 400, 'accepted an unpaired column');
    const preview = await visit(builder, form);
    strict_1.default.equal(preview.status, 200, 'linked document preview failed');
    strict_1.default.equal((0, staff_preview_client_js_1.field)(preview.html, 'previewLink'), item);
    strict_1.default.equal((0, staff_preview_client_js_1.field)(preview.html, 'previewLinkLabel'), 'Material');
    // A link alone does not opt into stock. A new preview binds the owner's
    // explicit choice before either save or submission accepts it.
    strict_1.default.match(preview.html, /<select name="previewStock"><option value="off" selected>.*value="take".*value="valued"/u);
    strict_1.default.doesNotMatch(preview.html, /type="hidden" name="previewStock"/u);
    const linkOnly = (0, staff_preview_client_js_1.field)(preview.html, 'previewSave');
    form.set('previewStock', 'take');
    const stockPreview = await visit(builder, form);
    strict_1.default.equal(stockPreview.status, 200, 'stock-enabled line preview failed');
    strict_1.default.match(stockPreview.html, /type="hidden" name="previewStock" value="take"/u);
    const stockSave = (0, staff_preview_client_js_1.field)(stockPreview.html, 'previewSave');
    const valued = new URLSearchParams(form);
    valued.set('previewStock', 'valued');
    const valuedPreview = await visit(builder, valued);
    strict_1.default.equal(valuedPreview.status, 200, 'valued line preview refused');
    strict_1.default.match(valuedPreview.html, /type="hidden" name="previewStock" value="valued"/u);
    strict_1.default.notEqual((0, staff_preview_client_js_1.field)(valuedPreview.html, 'previewSave'), stockSave, 'cost method was absent from the signed proposal');
    strict_1.default.notEqual(stockSave, linkOnly, 'stock choice did not change the reviewed proposal');
    if (withCost)
        form.set('previewStock', 'valued');
    form.set('previewSave', withCost ? (0, staff_preview_client_js_1.field)(valuedPreview.html, 'previewSave') : stockSave);
    const withoutStock = async (step) => {
        const changed = new URLSearchParams(form);
        changed.set('previewStock', withCost ? 'take' : 'valued');
        strict_1.default.equal((await visit(builder, changed)).status, 409, step + ' accepted a different cost method');
        changed.delete('previewStock');
        strict_1.default.equal((await visit(builder, changed)).status, 409, step + ' accepted the removal of stock from the reviewed change');
    };
    await withoutStock('save');
    const forged = new URLSearchParams(form);
    forged.set('previewLink', 'northstar.app:entity.unknown');
    strict_1.default.equal((await visit(builder, forged)).status, 403, 'saved a line reference to an unoffered target');
    const renamed = new URLSearchParams(form);
    renamed.set('previewLines', 'Details');
    strict_1.default.equal((await visit(builder, renamed)).status, 409, 'save accepted a different line table');
    strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), before, 'preview changed stored data');
    const reformatted = new URLSearchParams(form);
    reformatted.set('previewFormat1', 'shortCode');
    strict_1.default.equal((await visit(builder, reformatted)).status, 409, 'save accepted a changed line format');
    // Revoke only the linked record read after the host's last form check.
    // The proposal and review writers must both see that the choice is stale.
    const interrupt = async (action) => {
        const table = action === 'save'
            ? 'platform.customization_patches'
            : 'platform.release_activation_preparations';
        const original = (await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f))[table];
        let called = false;
        review.beforeWriter = async (actual) => {
            strict_1.default.equal(actual, action);
            called = true;
            await itemRead(false);
        };
        try {
            const result = await visit(builder, form);
            strict_1.default.ok(called, 'the permission change never reached the writer');
            strict_1.default.equal(result.status, 409, 'writer accepted stale line access at ' + action);
            strict_1.default.deepEqual((await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f))[table], original, 'stale line access wrote ' + table);
        }
        finally {
            delete review.beforeWriter;
            await itemRead(true);
        }
        form.delete('previewReview');
        form.delete('previewSave');
        form.set('previewBase', (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'));
        const fresh = await visit(builder, form);
        strict_1.default.equal(fresh.status, 200);
        form.set('previewSave', (0, staff_preview_client_js_1.field)(fresh.html, 'previewSave'));
    };
    await interrupt('save');
    const saved = await visit(builder, form);
    strict_1.default.equal(saved.status, 200, 'linked document save failed');
    const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
    const patchId = token.split('.')[0];
    strict_1.default.ok(patchId);
    const ids = [realm.tenantId, realm.environmentId, patchId];
    const header = 'northstar.app:entity.custom_work_log';
    const lines = header + '_lines';
    const stock = (0, index_js_1.deriveLineStockIds)(lines);
    const expected = {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Work log',
                fields: [{ label: 'Name', type: 'text', required: true }],
                companyOwnership: 'entityOwned',
                companyAccessIndex: 'scopeRecordId/v1',
            },
            {
                kind: 'addLink',
                entity: header,
                label: 'Location',
                target: 'northstar.app:entity.location',
                required: true,
            },
            {
                kind: 'addLineTable',
                entity: header,
                label: 'Entries',
                fields: [
                    { label: 'Description', type: 'text', required: true },
                    { label: 'Units', type: 'number' },
                    {
                        label: 'Resource',
                        type: 'code',
                        maximumLength: 80,
                        required: true,
                    },
                    { label: 'Measure', type: 'code', maximumLength: 32, required: true },
                    {
                        label: 'Amount',
                        type: 'exactDecimal',
                        precision: 38,
                        scale: 18,
                        required: true,
                    },
                ],
            },
            {
                kind: 'addLink',
                entity: lines,
                target: item,
                label: 'Material',
                required: true,
            },
            {
                kind: 'declareLineStock',
                schemaVersion: 'v6',
                recordType: header,
                lines: 'northstar.app:relation.custom_work_log_lines_parent',
                item: 'northstar.app:relation.custom_work_log_lines_material',
                quantity: 'northstar.app:field.custom_work_log_lines_units',
                location: {
                    on: 'header',
                    link: 'northstar.app:relation.custom_work_log_location',
                },
                take: { when: 'button' },
                returnPanel: true,
                costing: withCost ? 'withCost' : 'quantityOnly',
                putBackOn: [],
                ids: stock,
            },
        ],
    };
    const draft = await pool.query(`SELECT convert_from(p.payload,'UTF8')::jsonb AS change, p.resulting_release_id AS candidate
       FROM platform.customization_patches p
       JOIN platform.active_release_pointers a USING (tenant_id,environment_id)
       JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id) =
         (a.tenant_id,a.environment_id,a.release_id)
      WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.patch_id=$3
        AND p.channel='visualBuilder' AND p.parent_revision_id=r.app_package_revision_id
        AND p.resulting_release_id<>r.release_id`, ids);
    strict_1.default.equal(draft.rowCount, 1);
    strict_1.default.deepEqual(draft.rows[0].change, expected, 'wrong linked document saved');
    const savedOnly = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
    const preparations = 'platform.release_activation_preparations';
    strict_1.default.deepEqual(savedOnly[preparations], before[preparations]);
    form.delete('previewSave');
    form.set('previewReview', token);
    await withoutStock('review');
    const changed = new URLSearchParams(form);
    changed.set('previewValue', 'Count');
    strict_1.default.equal((await visit(builder, changed)).status, 409, 'review accepted a different line field');
    strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), savedOnly, 'refused review wrote rows');
    const relabeled = new URLSearchParams(form);
    relabeled.set('previewLinkLabel', 'Supplies');
    strict_1.default.equal((await visit(builder, relabeled)).status, 409, 'review accepted a different line reference');
    const reordered = new URLSearchParams(form);
    reordered.set('previewColumn1', 'Measure');
    reordered.set('previewColumn2', 'Resource');
    strict_1.default.equal((await visit(builder, reordered)).status, 409, 'review accepted different line labels');
    await interrupt('submit');
    const again = await visit(builder, form);
    strict_1.default.equal(again.status, 200);
    const newToken = (0, staff_preview_client_js_1.field)(again.html, 'previewReview');
    strict_1.default.equal(newToken.split('.')[0], patchId, 'a fresh permission check created a second draft');
    form.delete('previewSave');
    form.set('previewReview', newToken);
    const sent = await visit(builder, form);
    strict_1.default.equal(sent.status, 200, 'linked document submission failed');
    strict_1.default.match(sent.html, /Sent for review/u);
    const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
      WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, ids);
    strict_1.default.equal(pending.rowCount, 1, 'expected one linked document review');
    const terms = pending.rows[0].terms;
    strict_1.default.ok(terms);
    strict_1.default.equal(terms.candidate, draft.rows[0].candidate);
    strict_1.default.equal(terms.patches.length, 1);
    strict_1.default.equal(terms.patches[0].patch, patchId);
    strict_1.default.deepEqual(terms.patches[0].change, expected);
    const after = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
    for (const table of [
        'platform.active_release_pointers',
        'platform.release_approvals',
        'platform.release_activation_attempts',
        'platform.release_activation_history',
    ])
        strict_1.default.deepEqual(after[table], before[table], 'submission changed ' + table);
    const live = await visit(record);
    strict_1.default.equal(live.status, 200);
    strict_1.default.match(live.html, /Delivery reference/u);
    strict_1.default.doesNotMatch(live.html, /Work log/u);
    // Approve the actual submitted proposal with a different staff account.
    strict_1.default.equal(terms.patches[0].author, author);
    await strict_1.default.rejects(review.activate(patchId), {
        code: 'CUSTOMIZE_NOT_APPROVED',
    });
    const decision = await review.approve(terms.preparation, author);
    strict_1.default.notEqual(decision.approver, author);
    const activation = await review.activate(patchId);
    strict_1.default.equal(activation.status, 'activated');
    const actor = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
        tenantId: realm.tenantId,
        environmentId: realm.environmentId,
        digest: (0, staff_protocol_js_1.digest)(handle),
        foreground: false,
    })).enter({});
    const serving = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor);
    strict_1.default.ok(serving);
    strict_1.default.equal(serving.releaseId, terms.candidate);
    strict_1.default.equal(serving.fence, Number(terms.fence) + 1);
    const released = await pool.query(`SELECT convert_from(v.desired_state,'UTF8')::jsonb AS definition
       FROM platform.release_activation_verification_receipts a
       JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id) =
         (a.tenant_id,a.environment_id,a.activated_release_id)
       JOIN platform.app_package_revisions v
         ON (v.tenant_id,v.revision_id) = (r.tenant_id,r.app_package_revision_id)
      WHERE a.tenant_id=$1 AND a.environment_id=$2 AND a.activation_attempt_id=$3
        AND a.activated_release_id=$4 AND a.pointer_id=$5 AND a.fence=$6 AND a.status='SWAPPED_VERIFIED'`, [
        realm.tenantId,
        realm.environmentId,
        decision.attempt,
        serving.releaseId,
        serving.pointerId,
        serving.fence,
    ]);
    strict_1.default.equal(released.rowCount, 1);
    const model = released.rows[0].definition;
    // Observe the live release independently of the recorded change. These
    // checks cover the generated documents and their confirmation contracts.
    for (const entityId of [
        stock.slipEntityId,
        stock.slipLineEntityId,
        stock.returnEntityId,
    ]) {
        strict_1.default.equal(model.entities.filter((e) => e.entityId === entityId && e.lifecycle === 'active').length, 1, 'missing live stock document ' + entityId);
    }
    for (const [operationId, effect, entity] of [
        [stock.issueOperationId, 'issue', stock.slipEntityId],
        [stock.returnOperationId, 'return', stock.returnEntityId],
    ]) {
        const operation = model.operations.find((o) => o.operationId === operationId);
        strict_1.default.equal(operation?.confirmation, 'humanRequired');
        const block = operation?.documentPosting;
        strict_1.default.equal(block?.header.entity, entity);
        strict_1.default.equal(block?.effect, effect);
        strict_1.default.equal(block?.costing, withCost ? 'movingAverage' : 'quantityOnly', 'published action lost the chosen cost method');
        if (effect === 'return')
            strict_1.default.equal(block?.issueOperation, stock.issueOperationId);
    }
    for (const [source, target, ownership] of [
        [header, 'northstar.app:entity.location', 'reference'],
        [lines, header, 'parentScopedChild'],
        [lines, item, 'reference'],
    ]) {
        strict_1.default.equal(model.relations.filter((r) => r.sourceEntity.targetId === source &&
            r.targetEntity.targetId === target &&
            r.required &&
            r.ownership === ownership).length, 1, 'required relation missing from live document');
    }
    for (const [label, format] of [
        ['Resource', { kind: 'textFieldType', maximumLength: 80 }],
        ['Measure', { kind: 'textFieldType', maximumLength: 32 }],
        [
            'Amount',
            {
                kind: 'exactDecimalFieldType',
                precision: 38,
                scale: 18,
                representation: 'canonicalString',
            },
        ],
    ]) {
        const fields = model.fields.filter((field) => field.entity.targetId === lines && field.label === label);
        strict_1.default.equal(fields.length, 1, 'missing live line column ' + label);
        strict_1.default.equal(fields[0]?.presence, 'required');
        strict_1.default.deepEqual(fields[0]?.fieldType, { ...format, schemaVersion: 'v6' }, 'wrong live format for ' + label);
    }
    const units = model.fields.filter((f) => f.entity.targetId === lines && f.label === 'Units');
    strict_1.default.equal(units.length, 1);
    strict_1.default.equal(units[0]?.presence, 'optional');
    strict_1.default.equal(units[0]?.fieldType.kind, 'integerFieldType', 'published line field lost its type');
    await review.activate(patchId);
    strict_1.default.deepEqual(await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor), serving, 'a retry published the linked document twice');
    // Publication grants no data access. Enable the specific record and slip
    // permissions, including return read and confirmation, for this owner only.
    const permissions = (0, current_policy_js_1.currentPolicyBindingsFromPermissions)(model.permissions);
    const grants = ['custom_work_log', 'custom_work_log_lines'].flatMap((local) => ['read', 'create', 'update'].map((action) => 'northstar.app:permission.' + local + '_' + action));
    grants.push(stock.draftPermissionId, stock.issuePermissionId, stock.returnPermissionId, ...[stock.slipEntityId, stock.slipLineEntityId, stock.returnEntityId].map((id) => id.replace(':entity.', ':permission.') + '_read'));
    for (const id of grants) {
        const permission = permissions.find((p) => p.permissionId === id);
        strict_1.default.ok(permission, 'missing permission ' + id);
        await (0, staff_planning_session_js_1.ownerHolds)(pool, realm, permission);
    }
    const recordId = await enterLinkedDocument(f, handle, itemId);
    const returnLink = (target) => {
        const links = model.relations.filter((r) => r.sourceEntity.targetId === stock.returnEntityId &&
            r.targetEntity.targetId === target &&
            r.ownership === 'reference' &&
            r.required);
        strict_1.default.equal(links.length, 1, 'missing required return reference to ' + target);
        return links[0].relationId;
    };
    await (0, staff_document_stock_js_1.issueFromStaffDocument)(f, handle, recordId, itemId, stock, withCost, {
        host: returnLink(header),
        slip: returnLink(stock.slipEntityId),
    });
}
async function enterLinkedDocument(f, handle, itemId) {
    const visit = (0, staff_preview_client_js_1.transport)(f, handle);
    const formPath = '/?' +
        new URLSearchParams({
            surface: 'northstar.app:surface.custom_work_log_form',
            'northstar.app:parameter.custom_work_log_get_legal_entity_scope': f.company,
        });
    const opened = await visit(formPath);
    strict_1.default.equal(opened.status, 200, 'linked document editor did not open');
    const input = (id) => {
        const name = [...opened.html.matchAll(/name="(draft:[^"]+)"/gu)]
            .map((m) => m[1])
            .find((n) => n.endsWith(':northstar.app:' + id));
        strict_1.default.ok(name, 'missing linked record input ' + id);
        return name;
    };
    const title = input('field.custom_work_log_name');
    const location = input('relation.custom_work_log_location');
    const description = input('field.custom_work_log_lines_description');
    const units = input('field.custom_work_log_lines_units');
    const material = input('relation.custom_work_log_lines_material');
    const form = new URLSearchParams({
        _csrf: (0, staff_protocol_js_1.csrf)(handle),
        draftSession: (0, staff_preview_client_js_1.field)(opened.html, 'draftSession'),
        draftVersion: (0, staff_preview_client_js_1.field)(opened.html, 'draftVersion'),
        [material]: '',
        [title]: 'Inspection log',
        [location]: '',
        [description]: 'Checked boxes',
        [units]: '17',
        [input('field.custom_work_log_lines_resource')]: 'Part-AX19',
        [input('field.custom_work_log_lines_measure')]: 'Box',
        [input('field.custom_work_log_lines_amount')]: '7.125',
    });
    // Search and select through both rendered pickers. Each round trip
    // advances the same draft and must preserve the earlier selection.
    for (const [control, term, selected] of [
        [location, 'North depot', f.locationId],
        [material, 'Seal kit', itemId],
    ]) {
        const key = control.slice('draft:'.length);
        const search = 'search:' + key;
        strict_1.default.ok(opened.html.includes('value="' + search + '"'), term + ' search missing');
        form.set('draftAction', search);
        form.set('draftSearch:' + key, term);
        const results = await visit(formPath, form);
        strict_1.default.equal(results.status, 200, term + ' lookup failed');
        const choice = 'select:' + key + ':' + selected;
        strict_1.default.ok(results.html.includes('value="' + choice + '"'), 'missing choice for ' + term);
        form.set('draftVersion', (0, staff_preview_client_js_1.field)(results.html, 'draftVersion'));
        form.set('draftAction', choice);
        const chosen = await visit(formPath, form);
        strict_1.default.equal(chosen.status, 200, term + ' selection failed');
        strict_1.default.equal((0, staff_preview_client_js_1.field)(chosen.html, control), selected, 'the editor lost the selection for ' + term);
        strict_1.default.equal((0, staff_preview_client_js_1.field)(chosen.html, location), f.locationId, 'the editor lost the selected location');
        form.set('draftVersion', (0, staff_preview_client_js_1.field)(chosen.html, 'draftVersion'));
        form.set(control, selected);
        form.delete('draftSearch:' + key);
    }
    form.set('draftAction', 'save');
    const saved = await visit(formPath, form);
    strict_1.default.equal(saved.status, 303, 'linked document save returned ' +
        saved.status +
        ' ' +
        saved.html
            .replace(/<[^>]+>/gu, ' ')
            .replace(/\s+/gu, ' ')
            .slice(-480));
    const record = title.split(':')[1];
    strict_1.default.ok(record);
    const reopened = await visit(formPath + '&record=' + encodeURIComponent(record));
    strict_1.default.equal(reopened.status, 200, 'saved linked document did not reopen');
    for (const value of [
        'Inspection log',
        'Checked boxes',
        '17',
        'Part-AX19',
        'Box',
    ])
        strict_1.default.ok(reopened.html.includes('value="' + value + '"'), 'lost linked record value ' + value);
    // Header links are create-only. Check the saved relation and the exact
    // child of the header in storage, independent of the editor buffer.
    strict_1.default.ok(!reopened.html.includes('name="' + location + '"'), 'saved link became editable');
    strict_1.default.ok(!reopened.html.includes('name="' + material + '"'), 'saved line reference became editable');
    const table = (local) => 'north_star_module.' +
        (0, storage_js_1.physicalNameFor)('table', 'northstar.app:entity.custom_work_log' + local);
    const link = (local) => (0, storage_js_1.physicalNameFor)('column', 'northstar.app:relation.custom_work_log' + local + '/target-record-id');
    const column = (local) => (0, storage_js_1.physicalNameFor)('column', 'northstar.app:field.custom_work_log' + local);
    const rows = await f.pool.query(`SELECT h.${link('_location')} AS location, h.${column('_name')} AS title,
            l.${column('_lines_description')} AS description,l.${column('_lines_units')}::text AS units,
            l.${column('_lines_resource')} AS resource, l.${column('_lines_measure')} AS measure,
            l.${column('_lines_amount')}=7.125::numeric AS exact_amount,
            l.${link('_lines_material')} AS material
       FROM ${table('')} h
       JOIN ${table('_lines')} l ON (l.tenant_id,l.environment_id,l.legal_entity_id,l.${link('_lines_parent')}) =
         (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)
      WHERE h.tenant_id=$1 AND h.environment_id=$2 AND h.legal_entity_id=$3 AND h.record_id=$4`, [f.realm.tenantId, f.realm.environmentId, f.company, record]);
    strict_1.default.deepEqual(rows.rows, [
        {
            location: f.locationId,
            title: 'Inspection log',
            description: 'Checked boxes',
            units: '17',
            resource: 'Part-AX19',
            measure: 'Box',
            exact_amount: true,
            material: itemId,
        },
    ], 'expected one persisted line and its selected parent');
    return record;
}
async function publishStaffField(mode) {
    let interrupt = false;
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { pool, realm, review } = f;
        strict_1.default.ok(review);
        const handle = await (0, staff_preview_client_js_1.ownerSession)(f);
        await (0, staff_builder_preview_js_1.grantPreview)(f);
        const actor = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId: realm.tenantId,
            environmentId: realm.environmentId,
            digest: (0, staff_protocol_js_1.digest)(handle),
            foreground: false,
        })).enter({});
        const base = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor);
        strict_1.default.ok(base);
        const { record, builder } = (0, staff_builder_preview_js_1.previewPaths)(f);
        const visit = (0, staff_preview_client_js_1.transport)(f, handle);
        // Keep the original text case. The interrupted release also has to
        // preserve a different scalar through publication and recovery.
        const fieldType = mode === 'interrupted' ? 'number' : 'text';
        const opened = await visit(builder);
        const form = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)(opened.html, 'previewBase'),
            previewLabel: 'Delivery reference',
            previewType: fieldType,
        });
        const preview = await visit(builder, form);
        strict_1.default.equal(preview.status, 200);
        strict_1.default.equal((0, staff_preview_client_js_1.field)(preview.html, 'previewType'), fieldType, 'save offer lost the selected type');
        const saveToken = (0, staff_preview_client_js_1.field)(preview.html, 'previewSave');
        form.set('previewSave', saveToken);
        const saved = await visit(builder, form);
        strict_1.default.equal(saved.status, 200);
        const draft = review.saved();
        strict_1.default.ok(draft);
        strict_1.default.equal((0, staff_preview_client_js_1.field)(saved.html, 'previewType'), fieldType, 'review offer lost the selected type');
        const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
        form.delete('previewSave');
        form.set('previewReview', token);
        const savedOnly = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        const forged = new URLSearchParams(form);
        forged.set('previewReview', token.slice(0, -1) + (token.endsWith('0') ? '1' : '0'));
        strict_1.default.equal((await visit(builder, forged)).status, 409, 'review accepted a changed signature');
        const altered = new URLSearchParams(form);
        altered.set('previewLabel', 'Unreviewed change');
        strict_1.default.equal((await visit(builder, altered)).status, 409, 'review accepted a changed field');
        const changedType = new URLSearchParams(form);
        changedType.set('previewType', 'yesNo');
        strict_1.default.equal((await visit(builder, changedType)).status, 409, 'review accepted a changed field type');
        const mixed = new URLSearchParams(form);
        mixed.set('previewSave', saveToken);
        const anonymous = new URLSearchParams(form);
        anonymous.delete('_csrf');
        for (const denied of [mixed, anonymous])
            strict_1.default.ok([400, 403, 404, 409].includes((await visit(builder, denied)).status), 'invalid review reached submission');
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), savedOnly, 'refused form changed stored data');
        // Both proposals are valid against the same live table and fence.
        // Changing its generated search key twice before activation would
        // make the first staged catalog disagree with the second candidate.
        const competing = await review.draft(locationText('Second delivery note'), actor, base);
        strict_1.default.equal(competing.status, 'drafted');
        strict_1.default.notEqual(competing.releaseId, draft.releaseId);
        const refuseCompeting = () => strict_1.default.rejects(review.prepare(competing.patchId, actor, base), { code: 'CUSTOMIZE_DRAFT_STALE' }, 'a competing field reached storage');
        const assertStagedOnce = await observeStaging(f);
        const sent = await visit(builder, form);
        strict_1.default.equal(sent.status, 200, 'signed-in submission failed');
        strict_1.default.match(sent.html, /Sent for review/u);
        strict_1.default.match(sent.html, /Nothing has been published/u);
        strict_1.default.doesNotMatch(sent.html, /name="previewReview"/u);
        const once = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        await refuseCompeting();
        await refuseCompeting();
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), once, 'competing review changed stored data');
        const again = await visit(builder, form);
        strict_1.default.equal(again.status, 200);
        strict_1.default.match(again.html, /Sent for review/u);
        strict_1.default.notEqual(sent.instance, again.instance);
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), once, 'submission retry changed stored data');
        const pending = await pool.query(`SELECT preparation_id AS "preparationId" FROM platform.release_activation_preparations
            WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [realm.tenantId, realm.environmentId, draft.patchId]);
        strict_1.default.equal(pending.rowCount, 1, 'submission did not create exactly one review');
        const prepared = pending.rows[0];
        await strict_1.default.rejects(review.activate(draft.patchId), {
            code: 'CUSTOMIZE_NOT_APPROVED',
        });
        const result = await review.approve(prepared.preparationId, actor.principalId);
        strict_1.default.notEqual(result.approver, actor.principalId);
        // Approval consumes the decision, but storage still awaits activation.
        const approved = await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f);
        await refuseCompeting();
        await assertStagedOnce();
        strict_1.default.deepEqual(await (0, staff_builder_preview_js_1.staffPreviewSnapshot)(f), approved, 'competing retry changed approved storage');
        const approvals = await pool.query(`SELECT approving_human_id,staff_proof_id,activation_attempt_id,staff_review_target
       FROM platform.release_approvals WHERE tenant_id=$1 AND environment_id=$2 AND preparation_id=$3`, [realm.tenantId, realm.environmentId, prepared.preparationId]);
        strict_1.default.deepEqual(approvals.rows, [
            {
                approving_human_id: result.approver,
                staff_proof_id: result.proof,
                activation_attempt_id: result.attempt,
                staff_review_target: prepared.preparationId,
            },
        ]);
        strict_1.default.equal((await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor))?.releaseId, base.releaseId);
        const before = await visit(record);
        strict_1.default.equal(before.status, 200);
        strict_1.default.match(before.html, /North depot/u);
        strict_1.default.doesNotMatch(before.html, /Delivery reference/u);
        // Serving can lag a physical swap. At this cut the verifier kernel has
        // not even been constructed, so neither swap nor verification is due.
        const assertUnswapped = async () => {
            const pointer = await pool.query(`SELECT p.xmin::text, p.ctid::text FROM platform.active_release_pointers p
            WHERE (p.tenant_id,p.environment_id,p.pointer_id,p.release_id,p.fence)=($1,$2,$3,$4,$5)
              AND NOT EXISTS (SELECT FROM platform.release_activation_swap_receipts s
                WHERE (s.tenant_id,s.environment_id,s.activation_attempt_id)=($1,$2,$6))
              AND NOT EXISTS (SELECT FROM platform.release_activation_verification_receipts v
                WHERE (v.tenant_id,v.environment_id,v.activation_attempt_id)=($1,$2,$6))`, [
                realm.tenantId,
                realm.environmentId,
                base.pointerId,
                base.releaseId,
                base.fence,
                result.attempt,
            ]);
            strict_1.default.deepEqual(pointer.rows, approved['platform.active_release_pointers'], 'the pointer or decision changed before the approved retry');
        };
        await assertUnswapped();
        const alternate = await insertEquivalentPatch(f, actor, draft.patchId);
        await strict_1.default.rejects(review.activate(alternate), { code: 'CUSTOMIZE_NOT_APPROVED' }, 'a different patch used a signed decision');
        // Cut at the verifier handoff after the approved storage transaction
        // commits. The old release must still serve until that exact attempt
        // resumes, reusing its completed storage receipt.
        const storage = async () => (await pool.query(`SELECT g.generation_id, c.coordinator_id, r.receipt_id
             FROM north_star_internal.module_storage_generations g
             JOIN north_star_internal.module_storage_attempt_claims c USING (tenant_id,environment_id,generation_id)
             JOIN north_star_internal.module_storage_catalog_receipts r USING (tenant_id,environment_id,generation_id)
            WHERE g.tenant_id=$1 AND g.environment_id=$2 AND g.preparation_id=$3
              AND c.activation_attempt_id=$4 AND c.claim_state='COMPLETED'
              AND r.source_release_id=$5 AND r.target_release_id=$6
              AND r.receipt_state='READY_TO_SWAP' AND r.catalog_verified`, [
            realm.tenantId,
            realm.environmentId,
            prepared.preparationId,
            result.attempt,
            base.releaseId,
            draft.releaseId,
        ])).rows;
        let ready;
        if (mode === 'interrupted') {
            interrupt = true;
            await strict_1.default.rejects(review.activate(draft.patchId), /test cut before verifier handoff/);
            await assertUnswapped();
            ready = await storage();
            strict_1.default.equal(ready.length, 1, 'approved storage did not commit before the cut');
            strict_1.default.deepEqual(await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor), base);
            const interrupted = await visit(record);
            strict_1.default.equal(interrupted.status, 200);
            strict_1.default.match(interrupted.html, /North depot/u);
            strict_1.default.doesNotMatch(interrupted.html, /Delivery reference/u);
            await strict_1.default.rejects(review.activate(alternate), { code: 'CUSTOMIZE_NOT_APPROVED' }, 'another patch resumed an interrupted approval');
            await assertUnswapped();
        }
        const changed = await review.activate(draft.patchId);
        strict_1.default.equal(changed.status, 'activated');
        const live = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor);
        strict_1.default.equal(live?.releaseId, draft.releaseId);
        strict_1.default.equal(live?.fence, base.fence + 1);
        const verified = await pool.query(`SELECT status FROM platform.release_activation_verification_receipts
          WHERE tenant_id=$1 AND environment_id=$2 AND activation_attempt_id=$3
            AND activated_release_id=$4 AND pointer_id=$5 AND fence=$6`, [
            realm.tenantId,
            realm.environmentId,
            result.attempt,
            draft.releaseId,
            base.pointerId,
            base.fence + 1,
        ]);
        strict_1.default.deepEqual(verified.rows, [{ status: 'SWAPPED_VERIFIED' }]);
        // A field label renders identically for every type. Read the saved
        // patch and the actual live release to distinguish numbers from text.
        const released = await pool.query(`SELECT convert_from(p.payload,'UTF8')::jsonb->'field'->>'type' AS requested,
                field->>'presence' AS presence, field->'fieldType'->>'kind' AS kind
           FROM platform.customization_patches p
           JOIN platform.tenant_releases r
             ON (r.tenant_id,r.environment_id,r.release_id) =
                (p.tenant_id,p.environment_id,p.resulting_release_id)
           JOIN platform.app_package_revisions v
             ON (v.tenant_id,v.revision_id) = (r.tenant_id,r.app_package_revision_id)
           CROSS JOIN LATERAL jsonb_array_elements(convert_from(v.desired_state,'UTF8')::jsonb->'fields') field
          WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.patch_id=$3 AND r.release_id=$4
            AND field->>'label'='Delivery reference'
            AND field->'entity'->>'targetId'='northstar.app:entity.location'`, [realm.tenantId, realm.environmentId, draft.patchId, live?.releaseId]);
        strict_1.default.deepEqual(released.rows, [
            {
                requested: fieldType,
                presence: 'optional',
                kind: fieldType === 'number' ? 'integerFieldType' : 'textFieldType',
            },
        ], 'the saved and published field must retain its selected type');
        const after = await visit(record);
        strict_1.default.equal(after.status, 200);
        strict_1.default.match(after.html, /North depot/u);
        strict_1.default.doesNotMatch(after.html, /Second delivery note/u);
        strict_1.default.match(after.html, /Delivery reference/u, 'approved field did not render');
        await strict_1.default.rejects(review.activate(alternate), { code: 'CUSTOMIZE_NOT_APPROVED' }, 'a different patch claimed the live decision');
        await review.activate(draft.patchId);
        strict_1.default.deepEqual(await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor), live, 'activation replay changed the live release');
        await assertStagedOnce();
        if (mode === 'interrupted')
            strict_1.default.deepEqual(await storage(), ready, 'retry replaced the completed storage receipt');
        // Reopen Customize against the new live base. Reusing this fixture
        // keeps the complete signed-in journey on a single installation.
        // Both journeys start with a separately approved scalar. The recovered
        // release then exercises the same document path with valuation enabled.
        await publishLinkedDocument(f, handle, actor.principalId, mode === 'interrupted');
    }, {
        drafts: true,
        beforeSwap() {
            if (!interrupt)
                return;
            interrupt = false;
            throw new Error('test cut before verifier handoff');
        },
    });
}
