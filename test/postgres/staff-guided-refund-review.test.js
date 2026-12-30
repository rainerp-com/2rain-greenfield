"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-48 (estimate 686 s)
require("../helpers/use-orders-design.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const staff_refund_draft_js_1 = require("../../packages/postgres-provider/src/staff-refund-draft.js");
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const staff_field_preview_js_1 = require("../../packages/postgres-provider/src/staff-field-preview.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// BUILDER-AI-REVIEW-1: can a saved guided AI refund cross into the signed-in
// staff review route? A signed-in author drafts a listed customer refund in
// plain English through the real service (scripted model), then submits the
// saved patch through the same service call the signed-in "Send for review"
// uses (prepareStaffReview), with the generation read from the author's own
// issued view. Without a fresh Builder confirmation the AI
// proposal is refused: nothing is prepared, approved or activated. The
// smallest missing link is in docs/execution/audits/BUILDER-AI-REVIEW-1-boundary.md.
(0, node_test_1.default)('a saved guided AI refund is refused by the signed-in staff review route, and nothing is prepared or published', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const pool = f.review.runtime;
        const { tenantId, environmentId } = f.realm;
        const ns = 'northstar.app:';
        const credit = ns + 'entity.custom_customer_receipt';
        const { session, paid } = await (0, staff_customer_credit_js_1.publishCustomerCredit)(f);
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, session.handle);
        // The scripted model: choose the open-item kinds, then send the listed
        // refund selection. It never writes a member or an unlisted ID.
        const answers = [
            {
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
            },
            {
                name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'changeSet',
                    selection: {
                        kind: 'customerCreditRefund',
                        credit,
                        label: 'Guided refund',
                        applicationLabel: 'Guided refund application',
                        prefix: 'GR',
                    },
                },
            },
        ];
        let turn = 0;
        const model = {
            modelId: 'guided-refund-review',
            next() {
                const answer = answers[turn];
                turn += 1;
                strict_1.default.ok(answer, 'the drafter asked the model once too often');
                return Promise.resolve({
                    text: '',
                    toolCalls: [{ id: `t${String(turn)}`, ...answer }],
                });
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
            const preparations = async () => (await f.pool.query(`SELECT count(*)::int AS n FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId])).rows[0].n;
            const approvals = async () => (await f.pool.query(`SELECT count(*)::int AS n FROM platform.release_approvals
                WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId])).rows[0].n;
            const prepared = await preparations();
            const approved = await approvals();
            // 1. The signed-in author's guided AI draft is saved.
            const drafted = await entry.run({}, (view) => opened.service.draftFromRequest('Refund a customer their available credit in cash', undefined, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), { view, queries: queryGateway }));
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            strict_1.default.ok(drafted.status === 'drafted');
            const saved = (await f.pool.query(`SELECT channel, authored_by, patch_kind, convert_from(payload,'UTF8') AS payload
               FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`, [tenantId, environmentId, drafted.patchId])).rows[0];
            strict_1.default.equal(saved.channel, 'conversationalAi');
            strict_1.default.equal(saved.authored_by, session.actor.principalId);
            strict_1.default.equal(saved.patch_kind, 'changeSet');
            const parent = (0, index_js_1.canonicalAuthoredProjection)((await session.active()).definition);
            // The saved proposal is exactly a refund staff review would replay.
            strict_1.default.ok((0, index_js_2.matchesCustomerCreditRefund)(parent, (0, index_js_2.withoutEngineButtons)(JSON.parse(saved.payload))), 'the guided refund would not pass the staff review replay');
            // 2. The author submits it through the staff review service call,
            // with the generation their own issued view and read snapshot give.
            const submit = () => entry.run({}, async (view) => {
                const actor = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
                const policyEpoch = await (0, request_context_js_1.withReadSnapshot)(pool, () => (0, request_context_js_1.withTrustedRequestRead)(pool, actor, (_client, snapshot) => Promise.resolve(snapshot?.policyVersion)));
                strict_1.default.ok(policyEpoch, 'no policy epoch for the signed-in view');
                return f.review.prepare(drafted.patchId, actor, {
                    pointerId: view.pointer.pointerId,
                    releaseId: view.release.releaseId,
                    fence: view.pointer.fence,
                    policyEpoch,
                });
            });
            await strict_1.default.rejects(submit(), (error) => {
                strict_1.default.ok(error instanceof Error &&
                    'code' in error &&
                    error.code === 'CUSTOMIZE_CHANGE_NOT_FOUND', 'review: the guided AI refund crossed into staff review');
                return true;
            }, 'review: the guided AI refund crossed into staff review');
            // 3. Nothing was prepared, approved or published.
            strict_1.default.equal(await preparations(), prepared, 'a review was prepared');
            strict_1.default.equal(await approvals(), approved, 'an approval was recorded');
            strict_1.default.equal((await session.active()).release, paid.release, 'the guided refund was published');
        }
        finally {
            await opened.close();
        }
    }, { drafts: true });
});
// BUILDER-SHARED-REVIEW-1: the same saved guided AI refund reaches review
// only through the person's own fresh signed-in Builder confirmation. They
// enter the identical choices on the existing refund form; the save reuses
// the AI patch (same parent and digest); the refund screen verifies its own
// signed review token and confirms the change it rebuilt, which the service
// proves byte for byte against the stored patch. Submission by ID alone, a
// different change, a changed choice and an older policy epoch are refused.
// A different staff member then approves, and activation publishes it.
(0, node_test_1.default)('a fresh signed-in Builder confirmation of the identical guided refund reuses it, submits it and publishes it after independent review', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const review = f.review;
        const pool = review.runtime;
        const { tenantId, environmentId } = f.realm;
        const ns = 'northstar.app:';
        const credit = ns + 'entity.custom_customer_receipt';
        const names = {
            label: 'Guided refund',
            application: 'Guided refund application',
            prefix: 'GR',
        };
        const { session, paid } = await (0, staff_customer_credit_js_1.publishCustomerCredit)(f);
        const { visit, builder, handle } = session;
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, session.handle);
        const answers = [
            {
                name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
            },
            {
                name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                input: {
                    kind: 'changeSet',
                    selection: {
                        kind: 'customerCreditRefund',
                        credit,
                        label: names.label,
                        applicationLabel: names.application,
                        prefix: names.prefix,
                    },
                },
            },
        ];
        let turn = 0;
        const model = {
            modelId: 'guided-refund-shared-review',
            next() {
                const answer = answers[turn];
                turn += 1;
                strict_1.default.ok(answer, 'the drafter asked the model once too often');
                return Promise.resolve({
                    text: '',
                    toolCalls: [{ id: `s${String(turn)}`, ...answer }],
                });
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
            const stored = async (patchId) => (await f.pool.query(`SELECT channel, authored_by FROM platform.customization_patches
                WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`, [tenantId, environmentId, patchId])).rows[0];
            const preparedFor = async (patchId) => (await f.pool.query(`SELECT count(*)::int AS n FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patchId])).rows[0].n;
            const unavailable = (message) => (error) => {
                strict_1.default.ok(error instanceof Error &&
                    'code' in error &&
                    error.code === 'CUSTOMIZE_CHANGE_NOT_FOUND', message);
                return true;
            };
            // BUILDER-SHARED-REOPEN-1: the Builder's refund form, as served.
            const reopened = (html) => html.match(/<summary>Saved customer refund<\/summary>([\s\S]*?)<\/details>/u)?.[1];
            const filled = (section, key) => {
                const value = key === 'previewRefundCredit'
                    ? section.match(/<option value="([^"]+)" selected>/u)?.[1]
                    : section.match(new RegExp('name="' + key + '"[^>]*value="([^"]*)"', 'u'))?.[1];
                strict_1.default.ok(value, 'reopen: the saved refund did not fill ' + key);
                return value;
            };
            const blank = await visit(builder);
            strict_1.default.equal(blank.status, 200);
            strict_1.default.equal(reopened(blank.html), undefined, 'reopen: a refund was filled in before any was saved');
            // 1. The guided AI draft is saved for the signed-in author.
            const drafted = await entry.run({}, (view) => opened.service.draftFromRequest('Refund a customer their available credit in cash', undefined, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), { view, queries: queryGateway }));
            strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            const aiPatch = drafted.patchId;
            strict_1.default.deepEqual(await stored(aiPatch), {
                channel: 'conversationalAi',
                authored_by: session.actor.principalId,
            });
            // 2. The review service call, with the author's own generation,
            // refuses both the ID alone and a copy of the exact change that
            // did not come from a confirmed screen.
            const generation = async (view) => {
                const actor = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
                const policyEpoch = await (0, request_context_js_1.withReadSnapshot)(pool, () => (0, request_context_js_1.withTrustedRequestRead)(pool, actor, (_client, snapshot) => Promise.resolve(snapshot?.policyVersion)));
                strict_1.default.ok(policyEpoch, 'no policy epoch for the signed-in view');
                return {
                    actor,
                    base: {
                        pointerId: view.pointer.pointerId,
                        releaseId: view.release.releaseId,
                        fence: view.pointer.fence,
                        policyEpoch,
                    },
                };
            };
            await strict_1.default.rejects(entry.run({}, async (view) => {
                const { actor, base } = await generation(view);
                return review.prepare(aiPatch, actor, base);
            }), unavailable('shared: the AI refund was submitted by its ID alone'), 'shared: the AI refund was submitted by its ID alone');
            await strict_1.default.rejects(entry.run({}, async (view) => {
                const { actor, base } = await generation(view);
                const other = await (0, staff_field_preview_js_1.staffRefundPreview)(queryGateway, view, (await session.active())
                    .definition, {
                    credit,
                    label: names.label,
                    applicationLabel: names.application,
                    prefix: names.prefix,
                });
                strict_1.default.ok(other.status === 'preview');
                return review.prepare(aiPatch, actor, base, {
                    patchId: aiPatch,
                    change: other.change,
                });
            }), unavailable('shared: plain data was accepted as screen confirmation'), 'shared: plain data was accepted as screen confirmation');
            // Simulate a save returning the wrong patch ID. Even a real review
            // token for those other choices must fail the byte comparison.
            const otherScreen = (0, staff_refund_draft_js_1.staffRefundDraft)(pool, queryGateway, {
                key: (0, node_crypto_1.randomBytes)(32),
                write: async () => drafted,
                submit: review.prepare,
            });
            const other = await (0, request_context_js_1.withReadSnapshot)(pool, () => entry.run({}, (view) => otherScreen(view, {
                recordSurfaceId: ns + 'surface.location_detail',
                builderSurfaceId: ns + 'surface.location_detail_preview',
                queryId: ns + 'query.location_get',
                entityId: ns + 'entity.location',
            }, {
                credit,
                label: names.label,
                applicationLabel: names.application,
                prefix: 'GX',
            })));
            strict_1.default.ok(other && 'draft' in other && other.draft.submit);
            const receipt = await other.draft.save(other.draft.token);
            strict_1.default.ok(typeof receipt === 'object' && 'reviewToken' in receipt);
            await strict_1.default.rejects(other.draft.submit(receipt.reviewToken), unavailable('shared: a different refund confirmed the AI patch'), 'shared: a different refund confirmed the AI patch');
            strict_1.default.equal(await preparedFor(aiPatch), 0);
            // 3. BUILDER-SHARED-REOPEN-1: the author opens the Builder and the
            // saved proposal is filled in. The form posts back exactly what the
            // page shows, never the test's own choices: preview, then save,
            // which reuses the AI patch and offers its review token.
            const confirm = async () => {
                const page = await visit(builder);
                strict_1.default.equal(page.status, 200);
                const section = reopened(page.html);
                strict_1.default.ok(section, 'reopen: the saved AI refund was not filled in');
                strict_1.default.match(section, /Your saved refund draft is filled in/u);
                strict_1.default.doesNotMatch(section, /previewSave|previewRefundReview/u, 'reopen: the filled form offered a save or review token');
                strict_1.default.ok(!section.includes(aiPatch), 'reopen: the patch ID leaked');
                const shown = {
                    previewLabel: filled(section, 'previewLabel'),
                    previewRefundCredit: filled(section, 'previewRefundCredit'),
                    previewRefundPrefix: filled(section, 'previewRefundPrefix'),
                    previewRefundApplication: filled(section, 'previewRefundApplication'),
                };
                strict_1.default.deepEqual(shown, {
                    previewLabel: names.label,
                    previewRefundCredit: credit,
                    previewRefundPrefix: names.prefix,
                    previewRefundApplication: names.application,
                }, 'reopen: the filled form differs from the saved proposal');
                const form = (extra = {}) => new URLSearchParams({
                    _csrf: (0, staff_protocol_js_1.csrf)(handle),
                    previewBase: (0, staff_preview_client_js_1.field)(page.html, 'previewBase'),
                    ...shown,
                    ...extra,
                });
                const previewed = await visit(builder, form());
                strict_1.default.equal(previewed.status, 200, 'no Builder preview');
                const saved = await visit(builder, form({ previewSave: (0, staff_preview_client_js_1.field)(previewed.html, 'previewSave') }));
                strict_1.default.equal(saved.status, 200, 'no Builder save');
                strict_1.default.match(saved.html, /Draft already saved/u);
                const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewRefundReview');
                strict_1.default.equal(token.split('.')[0], aiPatch, 'shared: the Builder saved another patch than the AI refund');
                return { form, token };
            };
            const held = await confirm();
            // A changed choice cannot use this confirmation.
            const changed = await visit(builder, held.form({
                previewRefundPrefix: 'GX',
                previewRefundReview: held.token,
            }));
            strict_1.default.equal(changed.status, 409, 'a changed choice submitted');
            // A changed choice is a new preview that must be saved on its own:
            // it offers a save, never the saved patch's review.
            const repreview = await visit(builder, held.form({ previewRefundPrefix: 'GX' }));
            strict_1.default.equal(repreview.status, 200);
            strict_1.default.ok((0, staff_preview_client_js_1.field)(repreview.html, 'previewSave'));
            strict_1.default.doesNotMatch(repreview.html, /name="previewRefundReview"/u, 'reopen: a changed choice offered the saved patch for review');
            // A policy change makes the held confirmation stale. OWNER-SEAT-1:
            // the seat already holds this read, so unseat it first; the grant
            // then restores it and bumps the policy epoch either way.
            await (0, staff_books_start_js_1.unseatOwner)(f.pool, f.realm, ns + 'permission.custom_payment_allocation_read');
            await (0, staff_planning_session_js_1.planGrant)(f, paid.permissions)(ns + 'permission.custom_payment_allocation_read');
            const old = await visit(builder, held.form({ previewRefundReview: held.token }));
            strict_1.default.equal(old.status, 409, 'an older policy epoch submitted');
            strict_1.default.equal(await preparedFor(aiPatch), 0);
            // Without the live read of the credit the saved refund is not
            // reopened; restoring the read reopens it.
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
                strict_1.default.equal(result.rowCount, 1);
            };
            await receiptRead(false);
            const hidden = await visit(builder);
            strict_1.default.equal(hidden.status, 200);
            strict_1.default.equal(reopened(hidden.html), undefined, 'reopen: a refund of an unreadable credit was filled in');
            await receiptRead(true);
            // 4. A fresh confirmation submits the same patch for review. It is
            // not live until a different staff member approves it.
            const fresh = await confirm();
            const sent = await visit(builder, fresh.form({ previewRefundReview: fresh.token }));
            strict_1.default.equal(sent.status, 200, 'the fresh confirmation was refused');
            strict_1.default.match(sent.html, /Sent for review/u);
            strict_1.default.equal(await preparedFor(aiPatch), 1, 'shared: the confirmed AI refund was not prepared for review');
            strict_1.default.equal((await session.active()).release, paid.release, 'the refund went live without approval');
            const published = await (0, staff_customer_credit_js_1.activateReviewed)(session, aiPatch);
            strict_1.default.notEqual(published.release, paid.release);
            // A released refund is no longer a saved proposal to reopen.
            const after = await visit(builder);
            strict_1.default.equal(after.status, 200);
            strict_1.default.equal(reopened(after.html), undefined, 'reopen: the released refund was filled in again');
            // 5. The released definition binds the refund to the credit.
            const definition = published.definition;
            const refund = definition.entities.find((e) => e.label === names.label);
            const application = definition.entities.find((e) => e.label === names.application);
            strict_1.default.ok(refund && application, 'the refund was not published');
            const bound = (0, open_item_js_1.bindOpenItems)(definition);
            strict_1.default.ok(bound.status === 'bound');
            const operations = [...bound.binding.operations.values()];
            const issue = operations.find((b) => (0, open_item_js_1.isOpenItemTargetIssue)(b) &&
                b.issue.item.entityId === refund.entityId);
            strict_1.default.ok(issue && (0, open_item_js_1.isOpenItemTargetIssue)(issue));
            strict_1.default.deepEqual([
                issue.issue.item.direction,
                issue.issue.item.side,
                issue.issue.item.number.prefix,
                issue.issue.item.lines,
                issue.issue.item.posting?.counterRole.defaultRoleId,
                issue.issue.item.posting?.counterRole.allowedRoleIds,
            ], [
                'receivable',
                'debit',
                names.prefix,
                undefined,
                'northstar.ledger:role.cash',
                ['northstar.ledger:role.cash'],
            ]);
            const apply = operations.find((b) => b.bindingVersion === 'openItem.apply/v1' &&
                b.target.entityId === refund.entityId);
            strict_1.default.ok(apply && apply.bindingVersion === 'openItem.apply/v1');
            strict_1.default.deepEqual(issue.apply, apply);
            strict_1.default.equal(bound.binding.operations.get(issue.applyOperationId), apply);
            strict_1.default.equal(apply.source.entityId, credit);
            strict_1.default.equal(apply.application.entityId, application.entityId);
            // Provenance stays the AI draft's.
            strict_1.default.deepEqual(await stored(aiPatch), {
                channel: 'conversationalAi',
                authored_by: session.actor.principalId,
            });
        }
        finally {
            await opened.close();
        }
    }, { drafts: true });
});
