"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-138 (estimate 485 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const staff_ai_writer_js_1 = require("../helpers/staff-ai-writer.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const ns = 'northstar.app:';
const KEYS = [
    'previewPayableTarget',
    'previewLabel',
    'previewBillPrefix',
    'previewPayment',
    'previewPaymentPrefix',
    'previewAllocation',
];
// BUILDER-SUPPLIER-CONFIRM-1: a supplier settlement saved for the signed-in
// author through the AI channel is reopened in the Builder, previewed, saved
// (reusing the AI patch) and submitted with the Builder's own single-use
// confirmation. Before this packet the submit was refused
// (CUSTOMIZE_CHANGE_NOT_FOUND): the supplier screen sent no confirmation.
async function aiSupplierJourney(seed) {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { pool, review, handle, visit, builder, actor, active } = session;
        const { tenantId, environmentId } = session;
        const before = await active();
        const choice = {
            target: ns + 'entity.party',
            prefix: 'AB',
            paymentLabel: 'AI supplier payment',
            paymentPrefix: 'AP',
            applicationLabel: 'AI supplier allocation',
        };
        const label = 'AI supplier bill';
        const expected = {
            previewPayableTarget: choice.target,
            previewLabel: label,
            previewBillPrefix: choice.prefix,
            previewPayment: choice.paymentLabel,
            previewPaymentPrefix: choice.paymentPrefix,
            previewAllocation: choice.applicationLabel,
        };
        const stored = async (patchId) => (await pool.query(`SELECT channel, authored_by FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`, [tenantId, environmentId, patchId])).rows[0];
        const preparedFor = async (patchId) => (await pool.query(`SELECT count(*)::int AS n FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patchId])).rows[0].n;
        const section = (html) => html.match(/<summary>Saved supplier bills and payments<\/summary>([\s\S]*?)<\/details>/u)?.[1];
        // 1. Seed: the author's AI-channel save of the exact supplier change,
        // either through the service's draft call or a scripted model turn.
        let aiPatch;
        if (seed === 'service') {
            const opened = await (0, staff_ai_writer_js_1.openWriter)(f);
            try {
                const patch = (0, index_js_2.draftSupplierSettlement)((0, index_js_1.canonicalAuthoredProjection)(before.definition), label, choice);
                strict_1.default.ok(patch, 'no supplier settlement draft');
                const drafted = await opened.service.draft(patch, 'conversationalAi', undefined, actor);
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                aiPatch = drafted.patchId;
            }
            finally {
                await opened.close();
            }
        }
        else {
            // The scripted model picks only a supplier type it was offered.
            const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
            const seen = [];
            const answers = [
                {
                    name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                    input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
                },
                {
                    name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                    input: {
                        kind: 'changeSet',
                        selection: { kind: 'supplierSettlement', label, ...choice },
                    },
                },
            ];
            const model = {
                modelId: 'scripted-supplier-settlement',
                next(request) {
                    seen.push(request);
                    const answer = answers[seen.length - 1];
                    strict_1.default.ok(answer, 'the drafter asked the model once too often');
                    return Promise.resolve({
                        text: '',
                        toolCalls: [{ id: `m${String(seen.length)}`, ...answer }],
                    });
                },
            };
            const opened = await (0, staff_ai_writer_js_1.openWriter)(f, model);
            try {
                const drafted = await entry.run({}, (view) => opened.service.draftFromRequest('Set up supplier bills and payments', undefined, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), { view, queries: queryGateway }));
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                aiPatch = drafted.patchId;
            }
            finally {
                await opened.close();
            }
            const offered = JSON.stringify(seen[1]);
            strict_1.default.match(offered, /supplierSettlement/u, 'no supplier offered');
            strict_1.default.ok(offered.includes(choice.target), 'party not offered');
        }
        strict_1.default.deepEqual(await stored(aiPatch), {
            channel: 'conversationalAi',
            authored_by: actor.principalId,
        });
        // 2. A plain Builder visit fills the seeded choices; the form posts
        // back only what the page shows.
        const confirm = async () => {
            const page = await visit(builder);
            strict_1.default.equal(page.status, 200);
            const saved = section(page.html);
            strict_1.default.ok(saved, 'reopen: the AI supplier settlement was not filled');
            strict_1.default.doesNotMatch(saved, /previewSave|previewReview/u);
            strict_1.default.ok(!saved.includes(aiPatch), 'reopen: the patch ID leaked');
            const shown = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)(saved, 'previewBase'),
            });
            for (const key of KEYS) {
                const value = key === 'previewPayableTarget'
                    ? saved.match(/<option value="([^"]+)" selected>/u)?.[1]
                    : saved.match(new RegExp('name="' + key + '"[^>]*value="([^"]*)"', 'u'))?.[1];
                strict_1.default.equal(value, expected[key], 'reopen: wrong ' + key);
                shown.set(key, value);
            }
            const previewed = await visit(builder, shown);
            strict_1.default.equal(previewed.status, 200, 'no supplier preview');
            for (const key of KEYS.slice(1))
                strict_1.default.match(previewed.html, new RegExp('name="' + key + '"[^>]*value="' + expected[key] + '"'), 'preview: changed ' + key);
            const form = new URLSearchParams(shown);
            form.set('previewSave', (0, staff_preview_client_js_1.field)(previewed.html, 'previewSave'));
            const savedPage = await visit(builder, form);
            strict_1.default.equal(savedPage.status, 200, 'no supplier save');
            strict_1.default.match(savedPage.html, /Draft already saved/u);
            const token = (0, staff_preview_client_js_1.field)(savedPage.html, 'previewReview');
            strict_1.default.equal(token.split('.')[0], aiPatch, 'save: not the AI patch');
            form.delete('previewSave');
            return { form, token };
        };
        const held = await confirm();
        held.form.set('previewReview', held.token);
        strict_1.default.equal((await active()).release, before.release);
        // 3. Submit: the reused AI patch is sent for review.
        const sent = await visit(builder, held.form);
        strict_1.default.equal(sent.status, 200, 'the confirmed AI supplier was refused');
        strict_1.default.match(sent.html, /Sent for review/u);
        strict_1.default.equal(await preparedFor(aiPatch), 1);
        strict_1.default.equal((await active()).release, before.release);
        // 4. A different reviewer sees the expected terms and approves.
        const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
           FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, aiPatch]);
        strict_1.default.equal(pending.rowCount, 1);
        const terms = pending.rows[0].terms;
        for (const name of [label, choice.paymentLabel, choice.applicationLabel])
            strict_1.default.ok(String(terms.diff).includes(name), 'terms lost ' + name);
        const { approver } = await review.approve(terms.preparation, actor.principalId);
        strict_1.default.notEqual(approver, actor.principalId);
        strict_1.default.equal((await review.activate(aiPatch)).status, 'activated');
        const model = await active();
        strict_1.default.equal(model.release, terms.candidate);
        // Provenance stays the AI draft's.
        strict_1.default.deepEqual(await stored(aiPatch), {
            channel: 'conversationalAi',
            authored_by: actor.principalId,
        });
    }, { drafts: true });
}
(0, node_test_1.default)('a saved AI-channel supplier settlement reopened in the Builder reuses its patch, submits with a fresh confirmation and is approved by another reviewer', () => aiSupplierJourney('service'));
// Step 5: the scripted (never live) provider is offered the same supplier
// choices the Builder offers; its save takes the same reviewed path.
(0, node_test_1.default)('a scripted AI supplier settlement is reopened by hand, reused and independently reviewed', () => aiSupplierJourney('scriptedModel'));
