"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-83 (estimate 589 s)
require("../helpers/use-orders-design.js");
const require_order_approval_js_1 = require("../helpers/require-order-approval.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const archived_customization_runtime_js_1 = require("../helpers/archived-customization-runtime.js");
const postgres_js_1 = require("../helpers/postgres.js");
const customization_validation_suite_js_1 = require("../helpers/customization-validation-suite.js");
(0, node_test_1.default)('a released record button opens a no-script Task, checks grants and revisions, and commits once through its declared gateway operation', { timeout: 600_000 }, async () => {
    // REPORTS-1 s2 ride-along: the functional flow runs on the shipping
    // head release; the archived 39 reader has its own witness below.
    await (0, postgres_js_1.withEphemeralPostgres)('customize-popup', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-popup',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            port: 0,
        });
        await (0, require_order_approval_js_1.requireOrderApproval)(options);
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const surface = 'northstar.app:surface.item_detail', field = 'northstar.app:field.item_description', operation = 'northstar.app:operation.item_update';
            const target = (await opened.service.targets()).popupActions?.find((o) => o.surface === surface && o.target.kind === 'update');
            strict_1.default.ok(target, 'Customize offers the Item update Task');
            const customize = new URL('/?customize', app.baseUrl);
            const post = async (url, values, actor = 'buyer') => (await fetch(url, {
                method: 'POST',
                headers: {
                    origin: url.origin,
                    cookie: 'northstar-demo-actor=' + actor,
                },
                body: new URLSearchParams(values),
            })).text();
            const formKey = surface + '/' + operation;
            const editor = await (await fetch(new URL('/?customize&popup=' + encodeURIComponent(formKey), app.baseUrl))).text();
            strict_1.default.match(editor, /Button label/u);
            const draft = await post(customize, {
                action: 'draft',
                kind: 'addPopupActionRevision',
                popup: formKey,
                contract: target.target.contractVersion,
                label: 'Edit item note',
                predecessor: '',
                button: '',
                ['source:' + field]: 'entry',
            });
            const patchId = /data-customize-result="drafted" data-patch-id="([^"]+)"/u.exec(draft)?.[1];
            strict_1.default.ok(patchId, draft.slice(-2500));
            await opened.service.approve(patchId);
            const record = app.seededRecords.find((r) => r.operationId.endsWith(':operation.item_create'));
            strict_1.default.ok(record);
            await opened.service.activate(patchId);
            const option = (await opened.service.targets()).popupActions.find((o) => o.surface === surface && o.target.kind === 'update');
            const revision = option.existing[0];
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', surface);
            url.searchParams.set('record', record.recordId);
            const actualUrl = new URL((await fetch(url)).url);
            const receiptCount = async () => Number((await pool.query('SELECT count(*) FROM platform.semantic_operation_receipts WHERE tenant_id=$1 AND action_id=$2', [app.runtime.identity.tenantId, operation])).rows[0].count);
            const assistant = new session_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: app.runtime,
                companyId: agent_world_js_1.COMPANY,
                personHeaders: { cookie: 'northstar-demo-actor=buyer' },
                approve: () => Promise.resolve(false),
            });
            const assistantContext = () => assistant.turnContext({
                surfaceId: surface,
                recordId: record.recordId,
            });
            strict_1.default.ok((await assistantContext()).includes(revision.actionId), 'the assistant resolves this record button from its release');
            const start = await receiptCount();
            const button = { compositionAction: revision.actionId };
            const page = await (await fetch(actualUrl)).text();
            strict_1.default.ok(page.includes('value="' + revision.actionId + '"'), 'the record offers its custom action');
            const open = async () => {
                const html = await post(actualUrl, button);
                strict_1.default.match(html, /<dialog open[^>]*data-task-fallback="page"/u);
                // The press carries the record, the button and its token; the name
                // the program gives the operation is told to nobody (SMALL-CURES-1).
                const form = /<form class="composition-inputs"[^]*?<\/form>/u.exec(html)?.[0];
                strict_1.default.ok(form, 'the Task has no form');
                strict_1.default.match(form, new RegExp(`^[^>]*action="[^"]*record=${record.recordId}&`, 'u'));
                strict_1.default.ok(form.includes(`name="compositionAction" value="${revision.actionId}"`));
                strict_1.default.ok(!html.includes(operation), 'the page names an operation');
                const token = /name="taskToken" value="([^"]+)"/u.exec(form)?.[1];
                strict_1.default.ok(token);
                return { ...button, taskToken: token };
            };
            const first = await open(), stale = await open();
            strict_1.default.equal(await receiptCount(), start);
            const result = await post(actualUrl, {
                ...first,
                taskStage: 'apply',
                [field]: 'Dock three',
            });
            strict_1.default.match(result, /Edit item note: done/u);
            strict_1.default.equal(await receiptCount(), start + 1);
            await post(actualUrl, { ...first, taskStage: 'retry' });
            strict_1.default.equal(await receiptCount(), start + 1);
            const old = await post(actualUrl, {
                ...stale,
                taskStage: 'apply',
                [field]: 'Stale value',
            });
            strict_1.default.match(old, /Task unavailable/u);
            strict_1.default.doesNotMatch(old, /Edit item note: done/u);
            strict_1.default.equal(await receiptCount(), start + 1);
            const after = await (await fetch(actualUrl)).text();
            strict_1.default.match(after, /Dock three/u);
            strict_1.default.doesNotMatch(after, /Stale value/u);
            const { popupCommand, popupOptionId } = await import('../../packages/customization/src/popup-revision.js');
            const place = (await opened.service.targets()).popupActions.find((o) => (0, popup_actions_js_1.popupOperationId)(o)?.endsWith(':operation.purchase_order_release'));
            const send = popupCommand([place], {
                option: popupOptionId(place),
                label: 'Send to vendor',
                inputs: [
                    {
                        binding: place.fields[0].id,
                        source: 'constant',
                        value: 'Dock <3>',
                    },
                ],
            });
            const approved = await opened.service.draft(send, 'visualBuilder');
            strict_1.default.ok(approved.status === 'drafted', JSON.stringify(approved));
            await opened.service.approve(approved.patchId);
            await opened.service.activate(approved.patchId);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const supplier = app.seededRecords.find((r) => r.operationId.endsWith(':operation.party_create')).recordId;
            await world.invoke('party_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    'northstar.app:field.party_role_kind': 'northstar.app:option.supplier',
                    'northstar.app:field.party_role_status': 'northstar.app:option.active',
                },
                relations: {
                    'northstar.app:relation.party_role_party': supplier,
                },
            });
            const order = await world.create('purchase_order', {
                supplier_party_id: supplier,
                order_date: new Date().toISOString(),
                currency: 'CAD',
            });
            await world.create('purchase_order_line', {
                line_number: '1',
                item_id: record.recordId,
                ordered_quantity: '1',
                unit_price: '5',
            }, { order: order.recordId });
            const po = new URL('/', app.baseUrl);
            po.searchParams.set('surface', place.surface);
            po.searchParams.set('record', order.recordId);
            po.searchParams.set('northstar.app:parameter.commercial_purchase_order_get_legal_entity_scope', agent_world_js_1.COMPANY);
            const poUrl = new URL((await fetch(po)).url);
            const launch = { compositionAction: send.actionId };
            const openedTask = await post(poUrl, launch);
            const taskToken = /name="taskToken" value="([^"]+)"/u.exec(openedTask)?.[1];
            strict_1.default.ok(taskToken, openedTask.slice(-900));
            let task = { ...launch, taskToken };
            strict_1.default.doesNotMatch(await post(poUrl, { ...task, taskStage: 'apply' }), /Send to vendor: done/u);
            const review = async () => {
                const html = await post(poUrl, {
                    ...task,
                    taskStage: 'prepare',
                });
                strict_1.default.match(html, /Fixed value/u);
                strict_1.default.match(html, /Dock &lt;3&gt;/u);
                const id = /name="preparedId" value="([^"]+)"/u.exec(html)?.[1];
                strict_1.default.ok(id);
                return id;
            };
            const oldPreparation = await review();
            await post(poUrl, { ...task, taskStage: 'edit' });
            strict_1.default.doesNotMatch(await post(poUrl, {
                ...task,
                taskStage: 'confirm',
                preparedId: oldPreparation,
            }), /Send to vendor: done/u);
            const requested = await post(poUrl, {
                ...task,
                taskStage: 'requestApproval',
                preparedId: await review(),
            });
            strict_1.default.match(requested, /Approval requested/u);
            const worklist = new URL('/?recordApprovals', app.baseUrl);
            // Without a list of the company's own the address names the record that
            // waits, and the record itself shows what is asked.
            const waits = await (await fetch(worklist, {
                headers: { cookie: 'northstar-demo-actor=manager' },
            })).text();
            strict_1.default.match(waits, /data-waits/u);
            strict_1.default.ok(waits.includes(order.recordId));
            const decisions = await (await fetch(poUrl, {
                headers: { cookie: 'northstar-demo-actor=manager' },
            })).text();
            strict_1.default.match(decisions, /Dock &lt;3&gt;/u);
            const approvalId = /name="approvalId" value="([^"]+)"/u.exec(decisions)?.[1];
            strict_1.default.ok(approvalId);
            const decided = await post(worklist, {
                approvalId,
                decision: 'APPROVED',
                reason: 'Approved for delivery',
            }, 'manager');
            strict_1.default.match(decided, /Decision recorded/u);
            const reopenedTask = await post(poUrl, launch);
            const placementToken = /name="taskToken" value="([^"]+)"/u.exec(reopenedTask)?.[1];
            strict_1.default.ok(placementToken, reopenedTask.slice(-900));
            task = { ...launch, taskToken: placementToken };
            const completed = await post(poUrl, {
                ...task,
                taskStage: 'confirm',
                preparedId: await review(),
            });
            strict_1.default.match(completed, /Send to vendor: done/u);
            const placed = await world.read('purchase_order', order.recordId);
            strict_1.default.equal(placed.values['northstar.app:derived_state_field.machine.purchase_order_lifecycle'], 'northstar.app:state.purchase_order_released');
            const restrict = await opened.service.draft({
                kind: 'narrowPermission',
                roleKey: 'local-demo-full-release',
                target: { kind: 'operation', id: operation },
            }, 'visualBuilder');
            strict_1.default.ok(restrict.status === 'drafted', JSON.stringify(restrict));
            await opened.service.approve(restrict.patchId);
            await opened.service.activate(restrict.patchId);
            const denied = await opened.service.draft({
                ...revision,
                kind: 'addPopupActionRevision',
                revisionId: (0, node_crypto_1.randomUUID)(),
                predecessor: revision.revisionId,
            }, 'visualBuilder');
            strict_1.default.ok(denied.status === 'refused' &&
                denied.code === 'CUSTOMIZE_POPUP_OPERATION_DENIED', JSON.stringify(denied));
            strict_1.default.ok(!(await (await fetch(actualUrl)).text()).includes('value="' + revision.actionId + '"'));
            strict_1.default.ok(!(await assistantContext()).includes(revision.actionId), 'the assistant also withholds the restricted button');
            strict_1.default.doesNotMatch(await post(actualUrl, button), /name="taskToken"/u);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('a preceding serving reader admits the same tenant until Board activation', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-board-reader', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-board-reader',
            // Query-catalog rung 6 (DOCS-1's optional dependencies) is above
            // this reader too; the fixture leaves them out so only the Board
            // rung is measured.
            compiledApplication: (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const { defaultBoardChoices, draftBoardRevision } = await import('../../packages/customization/src/board-revision.js');
            const { BOARD_READER } = await import('../../packages/canonical-model/src/board.js');
            const target = (await opened.service.targets()).boards?.find((t) => t.frame.entityId === 'northstar.app:entity.purchase_order');
            strict_1.default.ok(target);
            const revision = draftBoardRevision(target, 'Purchase order board', defaultBoardChoices(target));
            const draft = await opened.service.draft(revision, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)(customization_validation_suite_js_1.PRECEDING_SERVING_READER, async (run) => {
                await (0, archived_customization_runtime_js_1.assertArchivedTenantEnvelope)(run);
                const read = () => (0, archived_customization_runtime_js_1.archivedRuntimeRead)(run, {
                    databaseUrl: options.databaseUrl,
                    identity: app.runtime.identity,
                });
                strict_1.default.equal((await read()).outcome, 'loaded');
                await opened.service.activate(draft.patchId);
                const refused = await read();
                strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
                strict_1.default.ok(refused.message?.includes('surface-manifest requires version ' +
                    BOARD_READER +
                    ' and this runtime supports ' +
                    (BOARD_READER - 1)), refused.message);
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', revision.surfaceId);
                const response = await fetch(url);
                const html = await response.text();
                strict_1.default.equal(response.status, 200, html.match(/data-diagnostic-code="[^"]+"/u)?.[0] ??
                    html.replace(/<[^>]+>/gu, ' ').slice(-900));
                strict_1.default.match(html, /<h1[^>]*>Purchase order board<\/h1>/u);
            });
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
