"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-391 (estimate 311 s)
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const staff_ai_writer_js_1 = require("../helpers/staff-ai-writer.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
// BUILDER-EXISTING-1: a record type published without the boxes. The
// assistant (a scripted model, never a live one) proposes clocked time and
// stock cost for it; the proposal opens in "Add to Jobs" on the Builder, filled in and with nothing to save or send; the
// author previews and saves it (the assistant's own patch, byte for byte) and
// sends it with the Builder's confirmation; another person approves it.
const ns = 'northstar.app:';
const JOBS = ns + 'entity.custom_jobs';
(0, node_test_1.default)('an assistant’s additions to an existing record type open in the form, and go live only as previewed', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, handle, visit, builder, actor, active } = session;
        const { tenantId, environmentId } = session;
        const made = await (0, staff_customer_credit_js_1.publishThroughReview)(session, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Jobs',
            previewLink: ns + 'entity.item',
            previewLinkLabel: 'Product',
            previewLines: 'Work lines',
            previewValue: 'Quantity',
            previewType: 'exactDecimal',
            previewStock: 'demandAndTakeWithCost',
        }), 'plain record type');
        // The author reads the type, as whoever built it does.
        await (0, staff_planning_session_js_1.planGrant)(f, made.permissions)(ns + 'permission.custom_jobs_read');
        // By hand: time alone stores nothing new, so it is not sent for review
        // by itself, and the page says so; nothing can be saved from it.
        const plain = await visit(builder);
        strict_1.default.equal(plain.status, 200, 'no Builder');
        strict_1.default.match(plain.html, /<summary>Add to Jobs<\/summary>/u);
        strict_1.default.match(plain.html, /cannot be sent for review by itself yet\. Tick it together with another choice here\./u);
        strict_1.default.match(plain.html, /Customer invoice for its lines:<\/strong> not possible\. Its lines have no money field/u);
        const ticked = (...boxes) => new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)(plain.html, 'previewBase'),
            previewLabel: 'Jobs',
            previewAdd: JOBS,
            ...Object.fromEntries(boxes.map((box) => [box, 'yes'])),
        });
        const alone = await visit(builder, ticked('previewAddTime'));
        strict_1.default.equal(alone.status, 422);
        strict_1.default.doesNotMatch(alone.html, /name="previewSave"/u);
        // The assistant proposes both.
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
        const answers = [
            {
                name: index_js_1.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareJournalCostObject'] },
            },
            {
                name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'changeSet',
                    selection: {
                        kind: 'recordAdditions',
                        target: JOBS,
                        timeEntries: true,
                        recordCost: true,
                    },
                },
            },
        ];
        let asked = 0;
        const model = {
            modelId: 'scripted-record-additions',
            next() {
                const answer = answers[asked++];
                strict_1.default.ok(answer, 'the drafter asked the model once too often');
                return Promise.resolve({
                    text: '',
                    toolCalls: [{ id: `m${String(asked)}`, ...answer }],
                });
            },
        };
        const opened = await (0, staff_ai_writer_js_1.openWriter)(f, model);
        let proposal;
        try {
            const drafted = await entry.run({}, (view) => opened.service.draftFromRequest('Let people clock in on jobs and put the parts’ cost on them', undefined, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), { view, queries: queryGateway }));
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            proposal = drafted.patchId;
        }
        finally {
            await opened.close();
        }
        // It opens filled in; opening offers nothing to save or send.
        const filled = await visit(builder);
        const section = /<summary>Saved additions to Jobs<\/summary>([\s\S]*?)<\/form>/u.exec(filled.html)?.[1];
        strict_1.default.ok(section, 'the proposal does not open in the form');
        for (const box of ['previewAddTime', 'previewAddCost'])
            strict_1.default.ok(section.includes(`name="${box}" value="yes" checked`), box + ' is not ticked');
        strict_1.default.doesNotMatch(filled.html, /name="preview(?:Save|Review)"/u);
        strict_1.default.ok(!filled.html.includes(proposal), 'the patch ID leaked');
        // Preview, then Save: the token stands for these two boxes only.
        const form = ticked('previewAddTime', 'previewAddCost');
        const previewed = await visit(builder, form);
        strict_1.default.equal(previewed.status, 200, 'no preview');
        strict_1.default.match(previewed.html, /They have no time from before this goes live\./u);
        const token = (0, staff_preview_client_js_1.field)(previewed.html, 'previewSave');
        const other = ticked('previewAddCost');
        other.set('previewSave', token);
        strict_1.default.doesNotMatch((await visit(builder, other)).html, /Draft (?:already )?saved/u, 'a token saved other choices than those previewed');
        form.set('previewSave', token);
        const saved = await visit(builder, form);
        strict_1.default.match(saved.html, /Draft already saved/u);
        const review = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
        strict_1.default.equal(review.split('.')[0], proposal, 'not the assistant’s patch');
        // Send, with the confirmation of this very preview; other boxes with
        // the same review token send nothing.
        other.delete('previewSave');
        other.set('previewReview', review);
        strict_1.default.doesNotMatch((await visit(builder, other)).html, /Sent for review/u, 'a review token sent other choices than those shown');
        form.delete('previewSave');
        form.set('previewReview', review);
        const sent = await visit(builder, form);
        strict_1.default.match(sent.html, /Sent for review/u);
        const live = await (0, staff_customer_credit_js_1.activateReviewed)(session, proposal);
        strict_1.default.equal((await active()).release, live.release);
        const stored = await pool.query(`SELECT channel, authored_by FROM platform.customization_patches
          WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`, [tenantId, environmentId, proposal]);
        strict_1.default.deepEqual(stored.rows, [
            { channel: 'conversationalAi', authored_by: actor.principalId },
        ]);
        // Live: both are there, and not offered again.
        const after = await visit(builder);
        strict_1.default.equal(after.status, 200);
        strict_1.default.match(after.html, /Jobs already has clocked time and the cost of taken stock\./u);
        strict_1.default.doesNotMatch(after.html, /name="previewAdd(?:Time|Cost)"/u);
    }, { drafts: true });
});
