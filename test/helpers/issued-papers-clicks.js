"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishPapersList = void 0;
exports.papersNotSent = papersNotSent;
/**
 * SOURCES-MORE-1 took the filter "Issued, not sent" off the list of every
 * document: which papers were not sent is told by "Issued papers", a list the
 * company makes itself, ready with one press in Customize. A signed-in owner may
 * not make a list over an engine yet (`STAFF_PARTS_CLOSED`, saveListView
 * `listLabel`), so the installer's Customize service adds it before anybody can
 * sign in (after that the database takes no change past the sign-in), and that is
 * counted as a debt. The list needs a paper to stand on: "Office bill". The type
 * a journey asks it about is made later, by the owner's own clicks, and the list
 * takes it in by itself.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:fs/promises");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const from_blank_debts_js_1 = require("./from-blank-debts.js");
const NS = 'northstar.app:';
const OFFICE_BILL = `${NS}entity.custom_office_bill`;
/** A bill the company writes for its supplier, and so sends. */
const officeBill = (authored) => {
    const change = (0, index_js_2.draftSupplierSettlement)(authored, 'Office bill', {
        target: NS + 'entity.party',
        prefix: 'OB',
        paymentLabel: 'Office payment',
        paymentPrefix: 'OP',
        applicationLabel: 'Office allocation',
    });
    strict_1.default.ok(change, 'no office bill');
    return {
        ...change,
        patches: change.patches.map((member) => 'entity' in member &&
            member.kind === 'declareOpenItem' &&
            member.entity === OFFICE_BILL
            ? { ...member, sending: 'marked' }
            : member),
    };
};
/** The ready list "Issued papers", for `afterInstall` of a staff fixture. */
const publishPapersList = (debts, installed) => (0, from_blank_debts_js_1.servicePublishesPapersList)(debts, async () => {
    const authoredPath = 'apps/web/release/app.authored.json';
    const authored = JSON.parse(await (0, promises_1.readFile)(authoredPath, 'utf8'));
    const customize = await (0, customization_service_js_1.openCustomizationService)({
        acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, authored.package.packageId),
        firstPartyAuthored: authored,
        compiledApplication: installed.compiled,
        databaseUrl: installed.databaseUrl('postgres'),
        tenantSlug: 'staff-browser',
        migrationsDirectory: 'db/migrations',
        capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
    });
    try {
        const publish = async (change) => {
            const draft = await customize.service.draft(change, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await customize.service.approve(draft.patchId);
            const live = await customize.service.activate(draft.patchId);
            strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
        };
        await publish(officeBill(authored));
        const { lists } = await customize.service.targets();
        const ready = lists.find(({ surfaceId }) => surfaceId === index_js_1.PAPERS_SOURCE)
            ?.ofSource?.ready?.[0];
        strict_1.default.ok(ready, 'Customize offers no ready list of the issued papers');
        await publish(ready.patches.length === 1
            ? ready.patches[0]
            : { kind: 'changeSet', patches: ready.patches });
    }
    finally {
        await customize.close();
    }
});
exports.publishPapersList = publishPapersList;
/** The papers that wait on "Issued, not sent", the first view of the list. */
async function papersNotSent(o) {
    await o.home();
    await o.sidebar('Issued papers');
    strict_1.default.match(await o.text(), /Issued, not sent/u);
    return (await o.table()).rows;
}
