"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-476 (estimate 276 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// BANK-RECONCILIATION-1 (review R2): the AI drafter's customer receipt
// selection through the real customization service, not a unit call with a
// hand-made list. A signed-in owner publishes a priced order with a customer
// bill; the provider then passes the readable list the Customize receipt
// form reads (DraftingOptions.receiptReadable), the scripted model (no key,
// no spend) is offered the bill as a receipt target, and the saved draft is
// the Customize form's receipt change: a receipt that posts to undeposited
// funds, which a bank deposit takes. Without the signed-in guided context
// the provider passes no list and the same selection is not drafted.
(0, node_test_1.default)('the provider offers the AI drafter the customer receipt the Customize form builds', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const ns = 'northstar.app:';
        const bill = ns + 'entity.custom_customer_bill';
        const session = await (0, staff_planning_session_js_1.planningSession)(f);
        const { handle, visit, builder } = session;
        const order = await (0, staff_customer_credit_js_1.publishThroughReview)(session, new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
            previewLabel: 'Dispatch orders',
            previewHeaderLink: ns + 'entity.party',
            previewHeaderLinkLabel: 'Customer',
            previewLink: ns + 'entity.item',
            previewLinkLabel: 'Product',
            previewLines: 'Entries',
            previewValue: 'Requested',
            previewType: 'exactDecimal',
            previewStock: 'demandAndTakeWithCost',
            previewStockLimit: 'Batch size',
            previewColumn1: 'Charge',
            previewFormat1: 'money',
            previewInvoice: 'Customer bill',
            previewInvoiceAmount: 'Charge',
            previewInvoicePrefix: 'CB',
        }), 'priced order');
        await (0, staff_planning_session_js_1.planGrant)(f, order.permissions)(ns + 'permission.custom_customer_bill_read');
        const { entry, queryGateway } = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, handle);
        const intent = {
            target: bill,
            label: 'Deposit receipt',
            prefix: 'DR',
            applicationLabel: 'Deposit allocation',
        };
        const seen = [];
        let answers = [];
        const model = {
            modelId: 'bank-receipt-provider',
            next(request) {
                seen.push(request);
                const answer = answers.shift();
                return Promise.resolve({
                    text: answer ? '' : 'no tool',
                    toolCalls: answer
                        ? [{ id: `r${String(seen.length)}`, ...answer }]
                        : [],
                });
            },
        };
        const script = () => {
            seen.length = 0;
            answers = [
                {
                    name: index_js_2.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
                    input: { kinds: ['declareOpenItem', 'declareOpenItemApplication'] },
                },
                {
                    name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                    input: {
                        kind: 'changeSet',
                        selection: { kind: 'customerReceipt', ...intent },
                    },
                },
            ];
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
        const offered = () => {
            const selection = seen[1]?.tools[0]?.inputSchema.properties?.selection;
            const variants = selection?.anyOf ??
                selection?.oneOf ??
                (selection ? [selection] : []);
            const receipt = variants.find((variant) => variant.properties?.kind?.const === 'customerReceipt' ||
                (variant.properties?.kind?.enum ?? []).includes('customerReceipt'));
            return receipt?.properties?.target?.enum ?? [];
        };
        try {
            // Without the signed-in guided context: no list, no receipt.
            script();
            const bare = await entry.run({}, (view) => opened.service.draftFromRequest('Record customer payments that we deposit to the bank later', undefined, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view)));
            strict_1.default.notEqual(bare.status, 'drafted', 'a receipt was drafted without the provider list');
            strict_1.default.deepEqual(offered(), []);
            // With it: the bill is offered and the form's change is saved.
            script();
            const drafted = await entry.run({}, (view) => opened.service.draftFromRequest('Record customer payments that we deposit to the bank later', undefined, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), { view, queries: queryGateway }));
            strict_1.default.ok(offered().includes(bill), 'the provider did not offer the readable customer bill: ' +
                JSON.stringify(offered()));
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            strict_1.default.ok(drafted.status === 'drafted');
            const saved = (await f.pool.query(`SELECT channel, convert_from(payload,'UTF8') AS payload
               FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`, [f.realm.tenantId, f.realm.environmentId, drafted.patchId])).rows[0];
            strict_1.default.equal(saved.channel, 'conversationalAi');
            const parent = (0, index_js_1.canonicalAuthoredProjection)((await session.active()).definition);
            const form = (0, index_js_2.draftCustomerReceipt)(parent, intent.label, intent);
            strict_1.default.ok(form, 'the Customize form builds no receipt here');
            const payload = JSON.parse(saved.payload);
            strict_1.default.deepEqual(payload.patches.map((p) => p.kind), form.patches.map((p) => p.kind), 'the AI draft is not the Customize form receipt');
            strict_1.default.equal(payload.patches.find((p) => p.kind === 'declareOpenItemPosting')
                ?.defaultRoleId, 'northstar.ledger:role.undeposited_funds', 'the drafted receipt does not wait in undeposited funds');
        }
        finally {
            await opened.close();
        }
    }, { drafts: true });
});
