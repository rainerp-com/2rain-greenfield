"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.wholeButton = exports.shares = exports.shareButton = exports.button = exports.SHARE = exports.types = exports.CLIENT = exports.PARENT = exports.PHASES = exports.PROJECT = exports.NS = void 0;
exports.sharesInCustomize = sharesInCustomize;
/**
 * EVERY-LINKED-1: projects agreed in phases, a deposit for each, and three
 * kinds of bill for them (a test case only, rule 17): one button bills the
 * phases in shares, one does so onto another kind of bill, one bills whole.
 */
const node_fs_1 = require("node:fs");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
exports.NS = 'northstar.app:';
const b = docgen_fixture_js_1.DOCGEN_BILL;
const f = b.field;
exports.PROJECT = `${exports.NS}entity.custom_project`;
exports.PHASES = `${exports.NS}entity.custom_project_lines`;
exports.PARENT = `${exports.NS}relation.custom_project_lines_parent`;
exports.CLIENT = `${exports.NS}relation.custom_project_client`;
const stored = { kind: 'stored', fieldLabel: 'Currency' };
const types = () => {
    const invoice = (0, docgen_fixture_js_1.docgenBillTypes)().patches.filter((patch) => !JSON.stringify(patch).includes('work_order') &&
        patch.label !== 'Work order');
    // Two more kinds of bill, for buttons that do not see the first one's.
    const another = (label) => JSON.parse(JSON.stringify(invoice.filter((patch) => patch.label !== 'Client' ||
        patch.kind !== 'addRecordType'))
        .replaceAll('custom_invoice', `custom_${label.toLowerCase()}_bill`)
        .replaceAll('"Invoice"', `"${label} bill"`)
        .replaceAll('"FN"', `"${label.slice(0, 2).toUpperCase()}"`));
    return {
        kind: 'changeSet',
        patches: [
            ...invoice,
            ...another('Share'),
            ...another('Whole'),
            {
                kind: 'addRecordType',
                label: 'Project',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Currency', type: 'currency', required: true },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: exports.PROJECT,
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Done' }],
                transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
            },
            {
                kind: 'addLink',
                entity: exports.PROJECT,
                label: 'Client',
                target: b.client,
                required: true,
            },
            {
                kind: 'addLineTable',
                entity: exports.PROJECT,
                label: 'Phases',
                fields: [
                    { label: 'Phase', type: 'text' },
                    { label: 'Agreed', type: 'money', currency: stored },
                    { label: 'Deposit', type: 'money', currency: stored },
                ],
            },
        ],
    };
};
exports.types = types;
exports.SHARE = {
    deposit: f('project_lines_deposit'),
    describe: f('invoice_lines_item'),
};
const button = (share, label = 'Bill phases', document = b.invoice) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: exports.PROJECT,
    target: {
        kind: 'bill',
        document,
        counterparty: exports.CLIENT,
        currency: { fieldId: f('project_currency') },
        lines: {
            kind: 'relation',
            relation: exports.PARENT,
            amount: f('project_lines_agreed'),
            ...(share && { share }),
        },
        earned: { kind: 'pressDay' },
    },
});
exports.button = button;
/** Shares of the same lines onto another kind of bill. */
const shareButton = () => (0, exports.button)({ ...exports.SHARE, describe: f('share_bill_lines_item') }, 'Share phases', `${exports.NS}entity.custom_share_bill`);
exports.shareButton = shareButton;
const shares = () => ({
    kind: 'changeSet',
    patches: [(0, exports.button)(exports.SHARE), (0, exports.shareButton)()],
});
exports.shares = shares;
/** Customize refuses it beside the others; a design from before may have it. */
const wholeButton = () => (0, exports.button)(undefined, 'Whole phases', `${exports.NS}entity.custom_whole_bill`);
exports.wholeButton = wholeButton;
/** The same without a database: what Customize lists, applies and says. */
function sharesInCustomize() {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const apply = (on, ...changes) => customization.applyCustomizationPatches(on, changes.map((change) => customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(change))));
    const made = apply(base, (0, exports.types)());
    if (made.status !== 'applied')
        throw new Error(JSON.stringify(made));
    const without = made.authored;
    const offers = customization
        .shareBillingTargets(without)
        .filter((t) => t.source === exports.PROJECT && t.document === b.invoice);
    const offered = offers.find((t) => t.amount === f('project_lines_agreed') && t.share?.deposit);
    const { member } = customization.draftLineBilling(offers, customization.lineBillingKey(offered), 'Bill phases');
    const applied = apply(without, member);
    if (applied.status !== 'applied')
        throw new Error(JSON.stringify(applied));
    const authored = applied.authored;
    const definition = (of) => (0, index_js_1.normalizeApplicationPackage)(of);
    /** What saving one more button says, as Customize asks it. */
    const saving = (more) => customization.applyCustomizationPatches(authored, [
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(more)),
    ], undefined, true);
    const refusal = (lines) => {
        const target = (0, exports.button)(exports.SHARE).target;
        const outcome = apply(without, {
            ...(0, exports.button)(exports.SHARE),
            target: { ...target, lines: { ...target.lines, ...lines } },
        });
        return JSON.stringify(outcome);
    };
    return {
        offers,
        member,
        without,
        authored,
        definition,
        saving,
        compiled: (0, open_item_fixture_js_1.compileOpenItems)(authored, (0, apply_js_1.customPermissionBindings)(authored)),
        refusals: {
            depositIsAmount: refusal({
                share: { ...exports.SHARE, deposit: f('project_lines_agreed') },
            }),
            noText: refusal({ share: { ...exports.SHARE, describe: f('invoice_number') } }),
        },
    };
}
