"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-8 (estimate 940 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const promises_1 = require("node:fs/promises");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const staff_field_preview_js_1 = require("../../packages/postgres-provider/src/staff-field-preview.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const staff_refund_draft_js_1 = require("../../packages/postgres-provider/src/staff-refund-draft.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// BUILDER-REFUND-DRAFT-1: a customer credit refund through the staff draft
// workflow. The provider rebuilds the refund from the active release for the
// signed-in actor, shows only display fields with a token, and records the
// exact change only on an explicit save that repeats every check. It never
// submits, approves, activates or pays.
(0, node_test_1.default)('a signed-in author saves a refund draft of a live customer credit only through an unchanged preview', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const pool = f.review.runtime;
        const { tenantId, environmentId } = f.realm;
        const ns = 'northstar.app:';
        const { session, paid } = await (0, staff_customer_credit_js_1.publishCustomerCredit)(f);
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, session.handle);
        const draft = (0, staff_refund_draft_js_1.staffRefundDraft)(pool, queryGateway, {
            key: (0, node_crypto_1.randomBytes)(32),
            write: f.review.draft,
        });
        const target = {
            recordSurfaceId: ns + 'surface.location_detail',
            builderSurfaceId: ns + 'surface.location_detail_preview',
            queryId: ns + 'query.location_get',
            entityId: ns + 'entity.location',
        };
        const credit = ns + 'entity.custom_customer_receipt';
        const refund = {
            credit,
            label: 'Customer refund',
            applicationLabel: 'Refund application',
            prefix: 'RF',
        };
        // One signed-in request each, inside one read snapshot.
        const call = (choice = refund, paired = target) => (0, request_context_js_1.withReadSnapshot)(pool, () => entry.run({}, (view) => draft(view, paired, choice)));
        const offered = async (choice) => {
            const result = await call(choice);
            strict_1.default.ok(result && 'draft' in result, 'no refund draft offered');
            return result;
        };
        const stored = async () => (await f.pool.query(`SELECT patch_id, channel, patch_kind, convert_from(payload,'UTF8') AS payload
               FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 ORDER BY created_at, patch_id`, [tenantId, environmentId])).rows;
        const proposals = async () => (await f.pool.query('SELECT count(*)::int AS n FROM platform.release_activation_preparations WHERE tenant_id=$1 AND environment_id=$2', [tenantId, environmentId])).rows[0].n;
        const grantRead = async (permission, enabled) => {
            const result = await f.pool.query(`UPDATE platform.current_policy_permission_grants AS g
              SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
             FROM platform.current_policy_roles AS r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key=$5
              AND g.permission_id=$4`, [
                tenantId,
                environmentId,
                enabled,
                permission,
                // OWNER-SEAT-1: the author grant is a seat row too.
                'staff-owner',
            ]);
            strict_1.default.ok((result.rowCount ?? 0) >= 1, 'no grant of ' + permission);
        };
        const read = (local, enabled) => grantRead(ns + 'permission.' + local, enabled);
        const patches = await stored();
        let submitted = await proposals();
        // The preview is display only: the credit, its customer, the cash
        // direction and a token. It writes nothing.
        const first = await offered();
        strict_1.default.equal(first.status, 'preview');
        strict_1.default.equal(first.entityLabel, 'Location');
        strict_1.default.deepEqual(first.refund, {
            label: 'Customer refund',
            applicationLabel: 'Refund application',
            prefix: 'RF',
            credit,
            creditLabel: 'Customer receipt',
            customerLabel: first.choices[0].customerLabel,
            debitRoleId: 'northstar.ledger:role.receivable',
            creditRoleId: 'northstar.ledger:role.cash',
        });
        strict_1.default.match(first.draft.token, /^[a-f0-9]{64}$/u);
        strict_1.default.doesNotMatch(JSON.stringify(first), /(?<!dis)patch|desired_state|"change"|definition|postings/iu, 'refund draft preview exposed the change');
        strict_1.default.deepEqual(await stored(), patches, 'refund preview saved');
        // Changed choices, a malformed token, or a request the actor cannot
        // make are refused without a draft.
        const other = await offered({ ...refund, label: 'Other refund' });
        strict_1.default.equal(await other.draft.save(first.draft.token), 'stale', 'refund draft saved with changed choices');
        strict_1.default.equal(await other.draft.save('not-a-token'), 'refused');
        strict_1.default.equal(await call(refund, {
            ...target,
            recordSurfaceId: target.builderSurfaceId,
            builderSurfaceId: target.recordSurfaceId,
        }), null, 'refund draft accepted a mismatched target');
        strict_1.default.deepEqual(await call({ ...refund, credit: ns + 'entity.custom_customer_bill' }), {
            status: 'invalid',
            entityLabel: 'Location',
            choices: first.choices,
            // DEPOSIT-HOLD-1: the record types money can be held for.
            heldTargets: [
                {
                    target: ns + 'entity.custom_dispatch_orders',
                    label: 'Dispatch orders',
                },
            ],
        }, 'refund draft accepted a credit that is not one');
        strict_1.default.deepEqual(await stored(), patches);
        // Each picker read is checked at preview and again at save: a preview
        // held across a change of the actor's reads is stale.
        for (const local of ['custom_customer_receipt_read', 'party_read']) {
            const held = await offered();
            await read(local, false);
            const hidden = await call();
            strict_1.default.equal(hidden?.status, 'invalid', 'refund draft offered without ' + local);
            strict_1.default.ok(hidden && !('draft' in hidden));
            strict_1.default.equal(await held.draft.save(held.draft.token), 'stale', 'refund draft saved after ' + local + ' was withheld');
            await read(local, true);
            strict_1.default.equal(await held.draft.save(held.draft.token), 'stale', 'refund draft saved across a change of ' + local);
        }
        await read('location_read', false);
        strict_1.default.equal(await call(), null, 'refund draft opened without a read of the target record type');
        await read('location_read', true);
        strict_1.default.deepEqual(await stored(), patches, 'a refused save wrote rows');
        const { visit, builder } = session;
        const initialPage = await visit(builder);
        strict_1.default.equal(initialPage.status, 200);
        strict_1.default.match(initialPage.html, /<summary>New customer refund<\/summary>/u);
        strict_1.default.ok(initialPage.html.includes(`<option value="${credit}">Customer receipt · `), 'the Builder did not offer the readable customer credit');
        // An explicit save of an unchanged preview records the exact refund
        // once, through the guarded draft service, and publishes nothing.
        const reviewed = await offered();
        strict_1.default.equal(await (await offered()).draft.save(reviewed.draft.token), 'saved');
        let after = await stored();
        strict_1.default.equal(after.length, patches.length + 1);
        const recorded = after.at(-1);
        strict_1.default.equal(recorded.channel, 'visualBuilder');
        strict_1.default.equal(recorded.patch_kind, 'changeSet');
        const parent = (0, index_js_1.canonicalAuthoredProjection)((await session.active()).definition);
        strict_1.default.ok((0, index_js_2.matchesCustomerCreditRefund)(parent, (0, index_js_2.withoutEngineButtons)(JSON.parse(recorded.payload))), 'the saved refund would not pass staff review');
        strict_1.default.equal((await session.active()).release, paid.release);
        strict_1.default.equal(await proposals(), submitted, 'the refund was submitted');
        const again = await offered();
        strict_1.default.equal(await again.draft.save(again.draft.token), 'reused');
        strict_1.default.deepEqual(await stored(), after);
        // BUILDER-REFUND-SCREEN-1: the same refund through the signed-in
        // Builder. Preview shows the terms and a save offer and writes nothing;
        // an explicit save records it once and a retry reuses it.
        const opened = await visit(builder);
        strict_1.default.equal(opened.status, 200);
        strict_1.default.match(opened.html, /<summary>Saved customer refund<\/summary>/u);
        strict_1.default.ok(opened.html.includes(`<option value="${credit}" selected>Customer receipt · `), 'the saved Customize draft did not select its readable credit');
        strict_1.default.match(opened.html, /name="previewLabel"[^>]*value="Customer refund"/u);
        strict_1.default.match(opened.html, /name="previewRefundPrefix"[^>]*value="RF"/u);
        strict_1.default.match(opened.html, /name="previewRefundApplication"[^>]*value="Refund application"/u);
        strict_1.default.deepEqual(await stored(), after, 'reopening saved another draft');
        const screen = (base, extra = {}) => new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(session.handle),
            previewBase: base,
            previewLabel: 'Screen refund',
            previewRefundCredit: credit,
            previewRefundPrefix: 'SR',
            previewRefundApplication: 'Screen application',
            ...extra,
        });
        const base = (0, staff_preview_client_js_1.field)(opened.html, 'previewBase');
        const shown = await visit(builder, screen(base));
        strict_1.default.equal(shown.status, 200, 'the Builder refused a refund preview');
        strict_1.default.match(shown.html, /debits receivables and credits cash/u);
        strict_1.default.match(shown.html, /<strong>Customer receipt<\/strong> credit/u);
        strict_1.default.doesNotMatch(shown.html, /desired_state|changeSet|declareOpenItem|northstar\.ledger:role/u, 'the Builder exposed the refund change');
        strict_1.default.doesNotMatch(shown.html, /name="previewReview"/u);
        const token = (0, staff_preview_client_js_1.field)(shown.html, 'previewSave');
        strict_1.default.deepEqual(await stored(), after, 'the refund screen saved early');
        const escaped = await visit(builder, screen(base, { previewLabel: 'Refund <west>' }));
        strict_1.default.equal(escaped.status, 200);
        strict_1.default.match(escaped.html, /Refund &lt;west&gt;/u);
        strict_1.default.doesNotMatch(escaped.html, /Refund <west>/u, 'the Builder rendered an unescaped refund name');
        strict_1.default.equal((await visit(builder, screen(base, {
            previewReview: after.at(-1).patch_id + '.' + token,
        }))).status, 400, 'the Builder accepted a refund with a review token');
        const changedScreen = await visit(builder, screen(base, { previewRefundPrefix: 'SX', previewSave: token }));
        strict_1.default.notEqual(changedScreen.status, 403, 'the Builder denied the refund token before checking changed choices');
        strict_1.default.equal(changedScreen.status, 409, 'changed refund choices must require another preview');
        strict_1.default.deepEqual(await stored(), after);
        const savedScreen = await visit(builder, screen(base, { previewSave: token }));
        strict_1.default.equal(savedScreen.status, 200, 'the Builder refund save failed');
        strict_1.default.match(savedScreen.html, /Draft saved for review/u);
        const screenRows = await stored();
        strict_1.default.equal(screenRows.length, after.length + 1);
        const screenPatch = JSON.parse(screenRows.at(-1).payload);
        strict_1.default.ok((0, index_js_2.matchesCustomerCreditRefund)(parent, (0, index_js_2.withoutEngineButtons)(screenPatch)), 'the saved Builder refund would not pass staff review');
        strict_1.default.match(screenRows.at(-1).payload, /Screen refund/u);
        const retried = await visit(builder, screen(base, { previewSave: token }));
        strict_1.default.equal(retried.status, 200, 'a refund save retry failed');
        strict_1.default.match(retried.html, /Draft already saved/u);
        strict_1.default.deepEqual(await stored(), screenRows, 'a retry saved twice');
        strict_1.default.equal((await session.active()).release, paid.release);
        strict_1.default.equal(await proposals(), submitted, 'the refund was submitted');
        // Without a read of the credit, the Builder offers no refund.
        await read('custom_customer_receipt_read', false);
        const withheld = await visit(builder);
        strict_1.default.equal(withheld.status, 200);
        strict_1.default.doesNotMatch(withheld.html, /previewRefundCredit/u, 'the Builder offered a refund of an unreadable credit');
        const refused = await visit(builder, screen((0, staff_preview_client_js_1.field)(withheld.html, 'previewBase')));
        strict_1.default.equal(refused.status, 422);
        strict_1.default.doesNotMatch(refused.html, /name="previewSave"/u);
        await read('custom_customer_receipt_read', true);
        strict_1.default.deepEqual(await stored(), screenRows);
        after = screenRows;
        // BUILDER-REFUND-SUBMIT-1: a saved refund is sent for review only with
        // its own review token, on a request that rebuilds the same refund from
        // the same release, record, choices and access. A retry adds nothing.
        const resave = async () => {
            const page = await visit(builder);
            const pageBase = (0, staff_preview_client_js_1.field)(page.html, 'previewBase');
            const previewed = await visit(builder, screen(pageBase));
            const saveToken = (0, staff_preview_client_js_1.field)(previewed.html, 'previewSave');
            const resaved = await visit(builder, screen(pageBase, { previewSave: saveToken }));
            strict_1.default.equal(resaved.status, 200);
            strict_1.default.match(resaved.html, /Draft already saved/u);
            strict_1.default.doesNotMatch(resaved.html, /name="previewReview"/u);
            return {
                base: pageBase,
                save: saveToken,
                review: (0, staff_preview_client_js_1.field)(resaved.html, 'previewRefundReview'),
            };
        };
        let current = await resave();
        const send = (extra = {}, at = current.base) => visit(builder, screen(at, { previewRefundReview: current.review, ...extra }));
        const savedId = current.review.split('.')[0];
        strict_1.default.equal(savedId, screenRows.at(-1).patch_id);
        strict_1.default.equal((await send({ previewRefundReview: savedId + '.' + current.save }))
            .status, 409, 'a refund save token submitted the refund');
        const fieldSubmit = await visit(builder, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(session.handle),
            previewBase: current.base,
            previewLabel: 'Dock instructions',
            previewReview: current.review,
        }));
        strict_1.default.ok([403, 409].includes(fieldSubmit.status), 'a refund review token submitted a field: ' + fieldSubmit.status);
        strict_1.default.equal((await visit(builder, screen(current.base, { previewReview: current.review }))).status, 400, 'the Builder accepted a refund with the field review control');
        strict_1.default.equal((await send({ previewSave: current.save })).status, 400, 'the Builder accepted a refund save and submission together');
        strict_1.default.equal((await send({ previewRefundPrefix: 'SX' })).status, 409, 'the Builder submitted a refund with changed choices');
        strict_1.default.equal(await proposals(), submitted, 'a refused refund submission prepared a review');
        await read('custom_customer_receipt_read', false);
        const lost = await visit(builder);
        strict_1.default.equal((await send({}, (0, staff_preview_client_js_1.field)(lost.html, 'previewBase'))).status, 403, 'the Builder submitted a refund without a read of the credit');
        await read('custom_customer_receipt_read', true);
        const regained = await visit(builder);
        strict_1.default.equal((await send({}, (0, staff_preview_client_js_1.field)(regained.html, 'previewBase'))).status, 409, 'a refund review token survived a change of access');
        strict_1.default.equal(await proposals(), submitted);
        current = await resave();
        const sent = await send();
        strict_1.default.equal(sent.status, 200, 'the Builder refund submission failed');
        strict_1.default.match(sent.html, /Sent for review/u);
        strict_1.default.equal(await proposals(), submitted + 1);
        const pendingRefund = async () => (await f.pool.query(`SELECT preparation_id FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, savedId])).rows;
        const pending = await pendingRefund();
        strict_1.default.equal(pending.length, 1, 'the review did not reference the saved refund');
        const resent = await send();
        strict_1.default.equal(resent.status, 200, 'a refund submission retry failed');
        strict_1.default.equal(await proposals(), submitted + 1, 'a refund submission retry prepared a second review');
        strict_1.default.deepEqual(await pendingRefund(), pending, 'a retry replaced the refund review');
        strict_1.default.deepEqual(await stored(), screenRows, 'submission saved a draft');
        strict_1.default.equal((await session.active()).release, paid.release);
        submitted += 1;
        // The draft service repeats the author check: a preview held across a
        // revoked author grant cannot save, and a new request sees nothing.
        const heldAuthor = await offered();
        await grantRead('northstar.runtime:permission.customize_author', false);
        strict_1.default.equal(await call(), null, 'revoked author reopened a refund');
        await strict_1.default.rejects(heldAuthor.draft.save(heldAuthor.draft.token), /customization author grant required/u);
        await grantRead('northstar.runtime:permission.customize_author', true);
        // A pointer moved outside verified activation: a new request finds no
        // active release, and a preview held from before cannot save.
        const heldPointer = await offered();
        await f.pool.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap');
        try {
            const moved = await f.pool.query(`UPDATE platform.active_release_pointers SET fence = fence + 1
            WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environmentId]);
            strict_1.default.equal(moved.rowCount, 1);
        }
        finally {
            await f.pool.query('ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap');
        }
        strict_1.default.equal(await (0, request_context_js_1.withReadSnapshot)(pool, () => entry.run({}, (view) => draft(view, target, refund))).catch(() => null), null, 'refund draft offered over a moved pointer');
        await strict_1.default.rejects(heldPointer.draft.save(heldPointer.draft.token), {
            code: 'CUSTOMIZE_ACTIVATION_UNVERIFIED',
        });
        strict_1.default.deepEqual(await stored(), after);
        strict_1.default.equal(await proposals(), submitted);
    }, { drafts: true });
});
// BUILDER-REFUND-CHOICE-LIVE-1: the plain-English drafter offers the listed
// refund choice to a signed-in staff author only through the real service,
// with the author's issued view and the live query gateway. The scripted
// model sees the credit the author may refund, never chooses an ID that was
// not listed, and a guided result saves only against the generation its
// choices were offered from.
(0, node_test_1.default)('a signed-in author drafts a listed customer refund in plain English, and a mid-turn revocation saves nothing', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const { tenantId, environmentId } = f.realm;
        const ns = 'northstar.app:';
        const credit = ns + 'entity.custom_customer_receipt';
        const { session, paid } = await (0, staff_customer_credit_js_1.publishCustomerCredit)(f);
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, session.handle);
        let script = [];
        const turns = [];
        const model = {
            modelId: 'refund-choice-live',
            async next(turn) {
                turns.push(turn);
                const step = script.shift();
                strict_1.default.ok(step, 'the drafter asked the model once too often');
                const input = (await step(turn));
                return {
                    text: '',
                    toolCalls: [{ id: `t${String(turns.length)}`, ...input }],
                };
            },
        };
        const authoredPath = 'apps/web/release/app.authored.json';
        const authored = JSON.parse(await (0, promises_1.readFile)(authoredPath, 'utf8'));
        const port = f.pool.options
            .port;
        const opened = await (0, customization_service_js_1.openCustomizationService)({
            acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, authored.package.packageId),
            firstPartyAuthored: authored,
            compiledApplication: (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'),
            databaseUrl: `postgresql://postgres@127.0.0.1:${String(port)}/postgres`,
            tenantSlug: 'staff-browser',
            migrationsDirectory: 'db/migrations',
            capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            draftingModel: () => Promise.resolve(model),
        });
        try {
            const { service } = opened;
            const choose = () => Promise.resolve({
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
            });
            const refund = (label) => ({
                name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'changeSet',
                    selection: {
                        kind: 'customerCreditRefund',
                        credit,
                        label,
                        applicationLabel: label + ' application',
                        prefix: 'RF',
                    },
                },
            });
            const offered = (turn) => {
                const selection = turn.tools[0].inputSchema.properties.selection;
                if (!selection)
                    return undefined;
                return (selection.oneOf ?? selection.anyOf ?? [selection]).find((v) => v.properties.kind?.const === 'customerCreditRefund')?.properties.credit?.enum;
            };
            // One signed-in request each. The service holds its own read
            // snapshot for the release and epoch; the model turn runs outside it.
            const ask = (guided) => entry.run({}, (view) => service.draftFromRequest('Refund a customer their available credit in cash', undefined, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), guided ? { view, queries: queryGateway } : undefined));
            const patches = async () => (await f.pool.query(`SELECT channel, convert_from(payload,'UTF8') AS payload
                 FROM platform.customization_patches
                WHERE tenant_id=$1 AND environment_id=$2 ORDER BY created_at, patch_id`, [tenantId, environmentId])).rows;
            const receiptRead = async (enabled) => {
                const result = await f.pool.query(`UPDATE platform.current_policy_permission_grants AS g
                SET revoked_at=CASE WHEN $3::boolean THEN NULL ELSE now() END
               FROM platform.current_policy_roles AS r
              WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
                AND g.permission_id=$4`, [
                    tenantId,
                    environmentId,
                    enabled,
                    ns + 'permission.custom_customer_receipt_read',
                ]);
                strict_1.default.ok((result.rowCount ?? 0) >= 1, 'no receipt read grant');
            };
            const before = await patches();
            // Without the signed-in view nothing is offered, and a selection
            // the model sends anyway is refused.
            // An invalid draft gets the service's two repair turns.
            const thrice = (label) => [1, 2, 3].map(() => () => Promise.resolve(refund(label)));
            script = [choose, ...thrice('Plain refund')];
            const closed = await ask(false);
            strict_1.default.equal(offered(turns.at(-1)), undefined);
            strict_1.default.doesNotMatch(turns.at(-1).system, /refunded in cash/u);
            strict_1.default.equal(closed.status, 'invalid');
            strict_1.default.deepEqual(await patches(), before, 'a closed request saved');
            // The author sees the credit they may refund. The receipt read is
            // revoked while the model drafts: the guided result is stale and
            // nothing is saved.
            script = [
                choose,
                async (turn) => {
                    strict_1.default.deepEqual(offered(turn), [credit]);
                    strict_1.default.match(turn.system, /refunded in cash/u);
                    strict_1.default.ok(turn.system.includes(JSON.stringify(credit)));
                    await receiptRead(false);
                    return refund('Revoked refund');
                },
            ];
            const revoked = await ask(true);
            strict_1.default.equal(revoked.status === 'refused' ? revoked.code : revoked.status, 'CUSTOMIZE_DRAFT_STALE', 'live: a guided refund saved after the author lost the credit read');
            strict_1.default.deepEqual(await patches(), before, 'a revoked refund saved');
            // The next request no longer offers it.
            script = [choose, ...thrice('Hidden refund')];
            strict_1.default.equal((await ask(true)).status, 'invalid', 'live: a revoked credit was offered again');
            strict_1.default.equal(offered(turns.at(-1)), undefined);
            strict_1.default.deepEqual(await patches(), before);
            await receiptRead(true);
            // Keep a caller's old picker read open on the gateway pool. The
            // service uses a second pool. Its newer epoch must never certify the
            // older choices, even though finishing the caller also refuses.
            const gatewayPool = f.review.runtime;
            const live = await session.active();
            script = [choose, ...thrice('Earlier view refund')];
            await strict_1.default.rejects((0, request_context_js_1.withReadSnapshot)(gatewayPool, () => entry.run({}, async (view) => {
                const eligible = await (0, staff_field_preview_js_1.readableRefundReferences)(queryGateway, view, (0, index_js_1.canonicalAuthoredProjection)(live.definition));
                strict_1.default.ok(eligible.some((choice) => choice.target === credit));
                await receiptRead(false);
                await service.draftFromRequest('Refund a customer their available credit in cash', undefined, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), { view, queries: queryGateway });
            }), { retry: false }), request_context_js_1.ReadSnapshotPolicyChangedError);
            strict_1.default.deepEqual(await patches(), before, 'live: an earlier picker read authorized a new draft');
            strict_1.default.equal(script.length, 0, 'the stale caller did not exercise drafting');
            strict_1.default.equal(offered(turns.at(-1)), undefined);
            await receiptRead(true);
            // With the read restored, one guided draft is saved as an AI draft
            // that staff review would replay; nothing is submitted or activated.
            script = [
                choose,
                (turn) => {
                    strict_1.default.deepEqual(offered(turn), [credit]);
                    return Promise.resolve(refund('Customer refund'));
                },
            ];
            const saved = await ask(true);
            strict_1.default.equal(saved.status, 'drafted', JSON.stringify(saved));
            strict_1.default.ok(saved.status === 'drafted' && !saved.reused);
            const after = await patches();
            strict_1.default.equal(after.length, before.length + 1);
            strict_1.default.equal(after.at(-1).channel, 'conversationalAi');
            const active = await session.active();
            strict_1.default.equal(active.release, paid.release, 'the refund was activated');
            strict_1.default.ok((0, index_js_2.matchesCustomerCreditRefund)((0, index_js_1.canonicalAuthoredProjection)(active.definition), (0, index_js_2.withoutEngineButtons)(JSON.parse(after.at(-1).payload))), 'the guided refund would not pass staff review');
            strict_1.default.equal(script.length, 0);
        }
        finally {
            await opened.close();
        }
    }, { drafts: true });
});
