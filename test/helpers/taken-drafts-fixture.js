"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SERVICE_INVOICE = exports.JOB = exports.BILL = void 0;
exports.takenDraftsApplication = takenDraftsApplication;
/**
 * BILL-TAKEN-1 beside HOURS-TO-BILL-1: one record ("Jobs") whose lines take
 * stock and whose people clock time, billed by two buttons; and two invoice
 * types, so that the button that bills what was taken can be moved from one to
 * the other. Every change is drafted by the function the Builder's form calls.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const labour_cost_fixture_js_1 = require("./labour-cost-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
Object.defineProperty(exports, "BILL", { enumerable: true, get: function () { return time_billing_fixture_js_1.BILL; } });
Object.defineProperty(exports, "JOB", { enumerable: true, get: function () { return time_billing_fixture_js_1.JOB; } });
Object.defineProperty(exports, "SERVICE_INVOICE", { enumerable: true, get: function () { return time_billing_fixture_js_1.SERVICE_INVOICE; } });
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
/** The invoice type of the Builder's order form, without its order. */
const invoiceType = (label, prefix) => (authored) => {
    const drafted = (0, index_js_1.draftLinkedDocument)(authored, entity('location'), 'Works', 'exactDecimal', {
        linesLabel: 'Work items',
        valueLabel: 'Quantity',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: entity('party') },
        reference: { label: 'Product', target: entity('item') },
        stock: 'demandAndTake',
        invoice: { label, amountLabel: 'Charge', prefix },
    });
    const { patches } = drafted;
    const from = patches.findIndex((p) => p.kind === 'addRecordType' && p.label === label);
    const to = patches.findIndex((p) => p.kind === 'declareDocumentGeneration');
    strict_1.default.ok(from > 0 && to > from, 'the order form changed its members');
    return { kind: 'changeSet', patches: patches.slice(from, to) };
};
const STEPS = [
    invoiceType('Customer bill', 'CB'),
    invoiceType('Service invoice', 'SI'),
    (authored) => (0, index_js_1.draftLinkedDocument)(authored, entity('location'), 'Jobs', 'exactDecimal', {
        linesLabel: 'Work lines',
        valueLabel: 'Quantity',
        columns: [
            { label: 'Quote', format: 'money' },
            { label: 'Charge', format: 'money' },
        ],
        headerReference: { label: 'Customer', target: entity('party') },
        reference: { label: 'Product', target: entity('item') },
        stock: 'demandAndTake',
        timeEntries: true,
    }),
    () => ({
        kind: 'addField',
        entity: entity(time_billing_fixture_js_1.JOB),
        field: { label: 'Rate', type: 'decimal', scale: 4 },
    }),
    (authored) => (0, time_billing_fixture_js_1.timeButton)(authored, time_billing_fixture_js_1.JOB, {
        rate: JSON.stringify({ fieldId: `${NS}:field.${time_billing_fixture_js_1.JOB}_rate` }),
        rounding: 'exact',
        detail: 'total',
        approvedStates: undefined,
    }),
];
function takenDraftsApplication() {
    const base = (0, labour_cost_fixture_js_1.readApp)();
    const patches = [];
    let authored = base;
    for (const [at, step] of STEPS.entries()) {
        const parsed = (0, index_js_1.parseCustomizationPatch)(step(authored));
        strict_1.default.ok(parsed.status === 'parsed', `change ${String(at)}: ${JSON.stringify(parsed).slice(0, 1500)}`);
        patches.push((0, index_js_1.preparePatchForRecording)(parsed.patch));
        const applied = (0, index_js_1.applyCustomizationPatches)(base, patches, undefined, true);
        strict_1.default.ok(applied.status === 'applied', `change ${String(at)}: ${JSON.stringify(applied).slice(0, 1500)}`);
        authored = applied.authored;
    }
    authored.package = base.package;
    return {
        authored,
        release: () => (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored)),
        /** The one listed button that bills what Jobs took onto `document`. */
        taken: (document) => {
            const listed = (0, index_js_1.takenBillingTargets)(authored).filter((t) => t.source === entity(time_billing_fixture_js_1.JOB) &&
                t.document === entity(document) &&
                t.amount.endsWith('_quote'));
            strict_1.default.equal(listed.length, 1, `one way to bill onto ${document}`);
            return (0, index_js_1.draftLineBilling)(listed, (0, index_js_1.lineBillingKey)(listed[0]), 'Bill what was taken').member;
        },
    };
}
