"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.timeBillingRelease = exports.releaseOf = exports.BEFORE_BUTTONS = exports.VISIT_RATE = exports.APPROVED = exports.RATES = exports.SERVICE_INVOICE = exports.BILL = exports.CALL = exports.VISIT = exports.JOB = void 0;
exports.timeButton = timeButton;
exports.timeBillingAuthored = timeBillingAuthored;
exports.twoInvoiceTypes = twoInvoiceTypes;
/**
 * HOURS-TO-BILL-1: the application two buttons that bill clocked time are
 * tested on, every change drafted by the function the Builder's form or the
 * assistant calls.
 *
 * - "Jobs" (lines, clocked time, pay rates, a customer invoice): time is sold
 *   at a rate per person from a table, each entry up to the next quarter
 *   hour, one line per entry, only once the job is "Time approved".
 * - "Visits" (no lines): time is sold at the visit's own rate, exactly, as
 *   one line without names, approved by nobody.
 * - "Calls" (no lines): time is sold at the customer's own rate, exactly, one
 *   line per person.
 *
 * Jobs and visits are test words only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const line_stock_js_1 = require("../../packages/customization/src/line-stock.js");
const cost_home_designs_js_1 = require("./cost-home-designs.js");
const labour_cost_fixture_js_1 = require("./labour-cost-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
const relation = (local) => `${NS}:relation.${local}`;
const field = (local) => `${NS}:field.${local}`;
exports.JOB = 'custom_jobs';
exports.VISIT = 'custom_visits';
exports.CALL = 'custom_calls';
exports.BILL = 'custom_customer_bill';
exports.SERVICE_INVOICE = 'custom_service_invoice';
exports.RATES = 'custom_billing_rates';
exports.APPROVED = `${NS}:state.${exports.JOB}_time_approved`;
const PERSON_RATE = JSON.stringify({
    table: entity(exports.RATES),
    value: field(`${exports.RATES}_rate`),
    person: relation(`${exports.RATES}_person`),
});
exports.VISIT_RATE = JSON.stringify({ fieldId: field(`${exports.VISIT}_rate`) });
function timeButton(authored, source, choice = {}, document = exports.BILL) {
    const targets = (0, index_js_1.timeBillingTargets)(authored).filter((t) => t.mapping.startsWith(`["${entity(source)}","${entity(document)}"`));
    strict_1.default.equal(targets.length, 1, `one way to bill the time of ${source}`);
    return (0, index_js_1.draftTimeBilling)(targets, 'Bill time', {
        mapping: targets[0].mapping,
        ...(source === exports.JOB
            ? {
                rate: PERSON_RATE,
                rounding: 'quarterHourUp',
                detail: 'entry',
                approvedStates: [exports.APPROVED],
            }
            : source === exports.VISIT
                ? { rate: exports.VISIT_RATE, rounding: 'exact', detail: 'total' }
                : {
                    rate: targets[0].rates.find((r) => r.label === 'Hourly rate of its Customer').id,
                    rounding: 'exact',
                    detail: 'person',
                }),
        ...choice,
    });
}
const link = (from, label, target) => ({
    kind: 'addLink',
    entity: entity(from),
    label,
    target: entity(target),
    required: true,
});
const recordType = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields,
});
const set = (patches) => ({ kind: 'changeSet', patches });
/** Jobs take stock at cost, so the company first says how goods come in. */
const ARRIVALS = [
    (authored) => (0, cost_home_designs_js_1.purchasesChange)(authored),
    (authored) => (0, cost_home_designs_js_1.deliveriesChange)(authored),
];
const STEPS = [
    (authored) => (0, index_js_1.draftLinkedDocument)(authored, entity('location'), 'Jobs', 'exactDecimal', {
        linesLabel: 'Work lines',
        valueLabel: 'Quantity',
        columns: [{ label: 'Charge', format: 'money' }],
        headerReference: { label: 'Customer', target: entity('party') },
        reference: { label: 'Product', target: entity('item') },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
        timeEntries: true,
        invoice: { label: 'Customer bill', amountLabel: 'Charge', prefix: 'CB' },
    }),
    () => ({
        kind: 'declareLabourCost',
        entity: entity(exports.JOB),
        worker: entity('party'),
    }),
    () => ({
        kind: 'extendLifecycle',
        entity: entity(exports.JOB),
        states: [{ label: 'Time approved', role: 'inProgress' }],
        transitions: [
            { label: 'Approve time', from: 'Open', to: 'Time approved' },
            { label: 'Close approved', from: 'Time approved', to: 'Closed' },
            { label: 'Withdraw approval', from: 'Time approved', to: 'Open' },
        ],
    }),
    () => set([
        recordType('Billing rates', [
            { label: 'Name', type: 'text', required: true },
            { label: 'Rate', type: 'decimal', scale: 4, required: true },
        ]),
        link(exports.RATES, 'Person', 'party'),
        recordType('Visits', [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Rate', type: 'decimal', scale: 4 },
        ]),
        link(exports.VISIT, 'Customer', 'party'),
        recordType('Calls', [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
        ]),
        link(exports.CALL, 'Customer', 'party'),
        {
            kind: 'addField',
            entity: entity('party'),
            field: { label: 'Hourly rate', type: 'number' },
        },
    ]),
    ...[exports.VISIT, exports.CALL].map((local) => (authored) => {
        const drafted = (0, index_js_1.draftTimeEntries)(authored, {
            entityId: entity(local),
        });
        return drafted.length === 1 ? drafted[0] : set(drafted);
    }),
    (authored) => timeButton(authored, exports.JOB),
    (authored) => timeButton(authored, exports.VISIT),
    (authored) => timeButton(authored, exports.CALL),
];
/** A second invoice type a button that bills time can be moved to. */
const SECOND_INVOICE = (authored) => (0, index_js_1.draftLinkedDocument)(authored, entity('location'), 'Works', 'exactDecimal', {
    linesLabel: 'Work items',
    valueLabel: 'Quantity',
    columns: [{ label: 'Charge', format: 'money' }],
    headerReference: { label: 'Customer', target: entity('party') },
    reference: { label: 'Product', target: entity('item') },
    stock: 'demandAndTake',
    invoice: { label: 'Service invoice', amountLabel: 'Charge', prefix: 'SI' },
});
/** The authored application after the first `count` changes (all by default). */
function timeBillingAuthored(count = STEPS.length, more = []) {
    const base = (0, labour_cost_fixture_js_1.readApp)();
    const applier = (0, index_js_1.createChainApplier)();
    const patches = [];
    let authored = base;
    for (const [at, step] of [
        ...((0, line_stock_js_1.takesAtCost)(base) ? [] : ARRIVALS),
        ...STEPS.slice(0, count),
        ...more,
    ].entries()) {
        const parsed = (0, index_js_1.parseCustomizationPatch)(step(authored));
        strict_1.default.ok(parsed.status === 'parsed', `change ${String(at)}: ${JSON.stringify(parsed).slice(0, 1500)}`);
        const attempt = (patch) => {
            const applied = (0, index_js_1.applyCustomizationPatches)(base, [...patches, patch], undefined, true, undefined, applier);
            strict_1.default.ok(applied.status === 'applied', `change ${String(at)}: ${JSON.stringify(applied).slice(0, 1500)}`);
            return applied.authored;
        };
        const recorded = (0, index_js_1.preparePatchForRecording)(parsed.patch);
        const next = attempt(recorded);
        // As Save does: the buttons an engine brings are written into the change.
        const patch = (0, index_js_1.withEngineButtons)(recorded, authored, next);
        authored = patch === recorded ? next : attempt(patch);
        patches.push(patch);
    }
    authored.package = base.package;
    return { base, authored, patches };
}
exports.BEFORE_BUTTONS = STEPS.length - 3;
const releaseOf = (authored) => (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
exports.releaseOf = releaseOf;
let fixture;
const timeBillingRelease = () => (fixture ??= (0, exports.releaseOf)(timeBillingAuthored().authored));
exports.timeBillingRelease = timeBillingRelease;
/** Two invoice types and no button that bills time: a test publishes them. */
function twoInvoiceTypes(more = []) {
    const { authored } = timeBillingAuthored(exports.BEFORE_BUTTONS, [
        SECOND_INVOICE,
        ...more,
    ]);
    return {
        release: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored)),
        button: (document) => timeButton(authored, exports.VISIT, {}, document),
    };
}
