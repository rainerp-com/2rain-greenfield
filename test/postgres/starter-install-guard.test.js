"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-539 (estimate 251 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const index_js_1 = require("../../packages/domain/src/starters/index.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_builder_preview_js_1 = require("../helpers/staff-builder-preview.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
// STARTER-INSTALL-1. The starter's own refusals, over the two real ERP
// listeners and the production drafting service: who sees the panel, a step
// before its links are live, a request that carries more than names, and the
// same step sent twice or under a second name.
(0, node_test_1.default)('a starter step is refused to a non-author, before its links are live, beyond its names, and a second time', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { pool, realm } = f;
        const session = await (0, staff_preview_client_js_1.ownerSession)(f);
        await (0, staff_builder_preview_js_1.withoutSeatAuthor)(f);
        const visit = (0, staff_preview_client_js_1.transport)(f, session);
        const { builder } = (0, staff_builder_preview_js_1.previewPaths)(f);
        const today = async () => {
            const landing = await visit('/');
            const page = landing.location
                ? await visit(landing.location.replace(realm.erpOrigin, ''))
                : landing;
            strict_1.default.equal(page.status, 200, 'Today is unavailable');
            return page.html;
        };
        const stored = async () => (await pool.query(`SELECT (SELECT count(*) FROM platform.customization_patches
                      WHERE tenant_id=$1 AND environment_id=$2)::text AS patches,
                    (SELECT count(*) FROM platform.staff_customize_review_requests
                      WHERE tenant_id=$1 AND environment_id=$2)::text AS requests`, [realm.tenantId, realm.environmentId])).rows[0];
        const request = (base, step, name, more = {}) => new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(session),
            previewBase: base,
            starterStep: step,
            previewLabel: name,
            ...more,
        });
        const none = { patches: '0', requests: '0' };
        // A person who may not customize: no panel, no link, no direct post.
        const denied = await visit(builder);
        strict_1.default.equal(denied.status, 404, 'a non-author opened Customize');
        strict_1.default.doesNotMatch(denied.html, /data-starter/u);
        strict_1.default.doesNotMatch(await today(), /data-starter-invite/u, 'Today offered the starter to a non-author');
        const direct = await visit(builder, request('a'.repeat(64), 'purchase-orders', 'Purchase orders'));
        strict_1.default.ok([403, 404, 409].includes(direct.status), 'a non-author posted a starter step: ' + String(direct.status));
        strict_1.default.deepEqual(await stored(), none);
        await (0, staff_builder_preview_js_1.grantPreview)(f);
        strict_1.default.match(await today(), /data-starter-invite[\s\S]*location_detail_preview/u, 'Today does not link the author to the starter');
        const opened = await visit(builder);
        strict_1.default.equal(opened.status, 200);
        const states = (html) => [
            ...html.matchAll(/data-starter-step="([^"]+)" data-starter-state="([^"]+)"/gu),
        ].map((one) => one.slice(1, 3).join(': '));
        strict_1.default.deepEqual(states(opened.html), [
            'purchase-orders: open',
            'goods-receipts: closed',
            'supplier-bills: closed',
            'supplier-payments: closed',
            'sales-orders: closed',
            'customer-payments: closed',
        ]);
        const base = (0, staff_preview_client_js_1.field)(opened.html, 'previewBase');
        // Control 1: a step whose link is not live is not previewed, saved or
        // sent, whatever tokens ride along.
        const early = { starterStep: 'goods-receipts', name: 'Goods receipts' };
        for (const more of [
            {},
            { previewSave: 'b'.repeat(64) },
            {
                previewReview: '00000000-0000-4000-8000-000000000000.' + 'b'.repeat(64),
            },
        ]) {
            const page = await visit(builder, request(base, early.starterStep, early.name, more));
            strict_1.default.ok([403, 409, 422].includes(page.status), 'a closed step was accepted: ' + String(page.status));
            strict_1.default.doesNotMatch(page.html, /Draft saved|Sent for review/u);
        }
        const closed = await visit(builder, request(base, early.starterStep, early.name));
        strict_1.default.equal(closed.status, 422, 'a closed step was previewed');
        strict_1.default.match(closed.html, /Not open yet\. Opens once Purchase orders is live\./u);
        strict_1.default.doesNotMatch(closed.html, /name="previewSave"/u);
        // Control 4: only names and the prefix may differ.
        for (const more of [
            // Whole, well-formed choices of the Builder's other forms: only the
            // starter's own rule refuses these two.
            {
                previewLines: 'Other lines',
                previewValue: 'Other',
                previewType: 'exactDecimal',
            },
            {
                previewReceiptTarget: 'northstar.app:entity.party',
                previewReceiptPrefix: 'X',
                previewApplication: 'Other uses',
            },
            { previewStock: 'demand' },
            { previewLines: 'Other lines', previewValue: 'Other' },
            { previewType: 'exactDecimal' },
            { previewLink: 'northstar.app:entity.party', previewLinkLabel: 'X' },
        ]) {
            const page = await visit(builder, request(base, 'purchase-orders', 'Purchase orders', more));
            strict_1.default.equal(page.status, 400, 'a starter step took another choice: ' + JSON.stringify(more));
        }
        for (const [name, more, words] of [
            ['Purchase orders', { starterPrefix: 'PO' }, /Only the names/u],
            ['  ', {}, /between 1 and 80 characters/u],
        ]) {
            const page = await visit(builder, request(base, 'purchase-orders', name, more));
            strict_1.default.equal(page.status, 422);
            strict_1.default.match(page.html, words);
        }
        const unknown = await visit(builder, request(base, 'nothing', 'X'));
        strict_1.default.equal(unknown.status, 422);
        strict_1.default.match(unknown.html, /not part of the starter app/u);
        // STARTER-2: the steps made of parts are named and closed here.
        const parts = index_js_1.DISTRIBUTION_STARTER.steps.filter((step) => step.kind === 'parts');
        strict_1.default.match(opened.html, new RegExp(`Not open here yet: ${String(parts.length)} more steps`, 'u'));
        for (const { id, name } of parts) {
            const page = await visit(builder, request(base, id, name));
            strict_1.default.equal(page.status, 422, 'a closed part was previewed: ' + id);
            strict_1.default.match(page.html, /This step is not open here yet\./u, id);
            strict_1.default.doesNotMatch(page.html, /name="previewSave"/u);
        }
        strict_1.default.deepEqual(await stored(), none, 'a refused step wrote a change');
        // Control 2: saved and sent twice (each listener once), one change and
        // one request.
        const form = request(base, 'purchase-orders', 'Purchase orders');
        const preview = await visit(builder, form);
        strict_1.default.equal(preview.status, 200, 'the open step was refused');
        strict_1.default.match(preview.html, /Plan incoming stock|On order/u);
        form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
        const saved = await visit(builder, form);
        strict_1.default.match(saved.html, /Draft saved for review/u);
        const again = await visit(builder, form);
        strict_1.default.match(again.html, /Draft already saved/u);
        strict_1.default.notEqual(saved.instance, again.instance);
        const draft = await visit(builder);
        strict_1.default.equal(states(draft.html)[0], 'purchase-orders: saved');
        const send = request(base, 'purchase-orders', 'Purchase orders', {
            previewReview: (0, staff_preview_client_js_1.field)(saved.html, 'previewReview'),
        });
        for (let press = 0; press < 2; press++) {
            const sent = await visit(builder, send);
            strict_1.default.equal(sent.status, 200, 'press ' + String(press + 1));
            strict_1.default.match(sent.html, /Sent for review/u);
        }
        const once = { patches: '1', requests: '1' };
        strict_1.default.deepEqual(await stored(), once, 'a step sent twice made two requests');
        // While it waits: shown as waiting, never live; what links to it stays
        // closed; and the step is not taken again under another name.
        const waiting = await visit(builder);
        // The fixture's worker may have prepared it for Decisions already.
        strict_1.default.match(states(waiting.html).slice(0, 2).join(', '), /^purchase-orders: (?:waiting|decision), goods-receipts: closed$/u);
        strict_1.default.doesNotMatch(waiting.html, /data-starter-form/u);
        const second = await visit(builder, request(base, 'purchase-orders', 'Buying orders'));
        strict_1.default.equal(second.status, 422, 'a waiting step was opened again');
        strict_1.default.match(second.html, /already sent for review as Purchase orders\. Withdraw that request first/u);
        // Withdrawn: the step says so and is offered again, under its names.
        const patch = /name="withdrawReview" value="([^"]+)"/u.exec(waiting.html)?.[1];
        strict_1.default.ok(patch);
        await visit('/?customize=withdraw-review', new URLSearchParams({ _csrf: (0, staff_protocol_js_1.csrf)(session), withdrawReview: patch }));
        const back = await visit(builder);
        strict_1.default.equal(states(back.html)[0], 'purchase-orders: refused');
        strict_1.default.match(back.html, /Withdrawn\./u);
        strict_1.default.match(back.html, /data-starter-form="purchase-orders"/u);
        strict_1.default.deepEqual(await stored(), once);
        // Sent again, approved, and given up by the staff worker. Five newer
        // requests push it off the page's own request lines: the step still
        // says that it did not go live, and is offered again.
        const resent = await visit(builder, form);
        const answered = await visit(builder, request(base, 'purchase-orders', 'Purchase orders', {
            previewReview: (0, staff_preview_client_js_1.field)(resent.html, 'previewReview'),
        }));
        strict_1.default.match(answered.html, /Sent for review/u);
        const { review } = f;
        strict_1.default.ok(review);
        await review.prepareRequested();
        const prepared = await pool.query(`SELECT preparation_id FROM platform.staff_customize_review_requests
          WHERE patch_id=$1 AND preparation_id IS NOT NULL
          ORDER BY requested_at DESC LIMIT 1`, [patch]);
        strict_1.default.equal(prepared.rowCount, 1, 'the step was not prepared');
        const owner = await (0, request_context_js_1.staffRequestEntry)(review.runtime, () => ({
            tenantId: realm.tenantId,
            environmentId: realm.environmentId,
            digest: (0, staff_protocol_js_1.digest)(session),
            foreground: false,
        })).enter({});
        const { attempt } = await review.approve(prepared.rows[0].preparation_id, owner.principalId);
        strict_1.default.equal(states((await visit(builder)).html)[0], 'purchase-orders: waiting');
        const reason = 'Another change went live before it.';
        await pool.query(`INSERT INTO platform.staff_activation_give_ups
           (tenant_id, environment_id, activation_attempt_id, failures, reason)
         VALUES ($1,$2,$3,1,$4)`, [realm.tenantId, realm.environmentId, attempt, reason]);
        const serving = await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, owner);
        strict_1.default.ok(serving);
        const pin = {
            pointerId: serving.pointerId,
            releaseId: serving.releaseId,
            fence: serving.fence,
        };
        for (let newer = 1; newer <= 5; newer++) {
            const drafted = await review.drafting.draftStaffPreview({
                kind: 'addField',
                entity: 'northstar.app:entity.location',
                field: { type: 'text', label: `Newer note ${String(newer)}` },
                screens: 'record',
            }, owner, pin);
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await review.drafting.requestStaffReview(drafted.patchId, owner, pin);
            // Three may wait at a time; a withdrawn one keeps its line.
            await visit('/?customize=withdraw-review', new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(session),
                withdrawReview: drafted.patchId,
            }));
        }
        const later = await visit(builder);
        strict_1.default.doesNotMatch(later.html, /<li data-review-request="NOT_LIVE">/u, 'the older request is still on the page, so the test proves nothing');
        strict_1.default.equal(states(later.html)[0], 'purchase-orders: refused', 'a step that never goes live still reads as waiting');
        strict_1.default.ok(later.html.includes(`Approved, but it did not go live: ${reason}`));
        strict_1.default.match(later.html, /data-starter-form="purchase-orders"/u);
    }, { drafts: true });
});
