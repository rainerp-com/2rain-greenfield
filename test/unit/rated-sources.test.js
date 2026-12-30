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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RATED-SOURCES-1 through Customize, without PostgreSQL: a collected
 * record's price may be a band of an owner-built rate table (matched on the
 * record's own keys, chosen by its quantity or another of its numbers), and
 * its quantity and price may be any calculated value (a formula). What the
 * binder accepts and refuses in plain sentences, the band rule (an edge is
 * billed once, in the band that starts there), the preview, and the one
 * catalog both the Customize form and the AI drafter draft from. Freight,
 * mileage and rentals are a test case only (rule 17).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const collect_draft_js_1 = require("../../packages/customization/src/collect-draft.js");
const customize_collect_form_js_1 = require("../../apps/web/src/customize-collect-form.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const billable_fixture_js_1 = require("../helpers/billable-fixture.js");
const rated_fixture_js_1 = require("../helpers/rated-fixture.js");
const r = rated_fixture_js_1.RATED;
const f = r.field;
const code = 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID';
function apply(member, on) {
    return customization.applyCustomizationPatches(on, [
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(member)),
    ]);
}
let types = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
for (const member of [
    ...(0, billable_fixture_js_1.billableTypes)(),
    (0, rated_fixture_js_1.ratedTypes)(),
    (0, rated_fixture_js_1.ratedLinkedTypes)(),
    (0, rated_fixture_js_1.ratedFormulas)(),
]) {
    const outcome = apply(member, types);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    types = outcome.authored;
}
const refusalOn = (member, on) => {
    const outcome = apply(member, on);
    return outcome.status === 'refused'
        ? `${outcome.code}: ${outcome.message}`
        : outcome.status;
};
const refusal = (member) => refusalOn(member, types);
const sources = (0, rated_fixture_js_1.ratedSources)();
const withSource = (index, patch) => (0, rated_fixture_js_1.collectRated)({
    target: {
        kind: 'collect',
        period: { from: f('invoice_period_from'), to: f('invoice_period_to') },
        sources: sources.map((s, k) => (k === index ? { ...s, ...patch } : s)),
    },
});
/** The shipment's price with its one lookup changed (the formula reads it). */
const withBand = (patch) => {
    const price = sources[0].price;
    const lookup = { ...price.lookups[0], ...patch };
    return withSource(0, {
        price: {
            expression: { kind: 'field', fieldId: lookup.value },
            lookups: [lookup],
        },
    });
};
const withPrice = (price) => withSource(0, { price });
// ------------------------------------------------------------ the band rule
const row = (from, price, ...keys) => ({
    from,
    price,
    keys,
});
const sheet = [
    row('0', '1.20', 'Z1', 'A'),
    row('100', '0.90', 'Z1', 'A'),
    row('500', '0.70', 'Z1', 'A'),
    row('0', '2.00', 'Z2', 'A'),
    row('0', '1.10', 'Z1', 'B'),
    row('100', '0.80', 'Z1', 'B'),
];
const pick = (measure, zone = 'Z1', name = 'A') => (0, document_generation_js_1.selectBand)(sheet, [zone, name], [false, false], measure);
(0, node_test_1.default)('a value on a band edge is in the band that starts there, and only there', () => {
    strict_1.default.deepEqual(pick('99.99'), { kind: 'price', price: '1.20', from: '0' });
    strict_1.default.deepEqual(pick('100'), { kind: 'price', price: '0.90', from: '100' });
    strict_1.default.deepEqual(pick('100.00'), {
        kind: 'price',
        price: '0.90',
        from: '100',
    });
    strict_1.default.deepEqual(pick('100.01'), {
        kind: 'price',
        price: '0.90',
        from: '100',
    });
    strict_1.default.deepEqual(pick('500'), { kind: 'price', price: '0.70', from: '500' });
    strict_1.default.deepEqual(pick('9999'), { kind: 'price', price: '0.70', from: '500' });
    strict_1.default.deepEqual(pick('0'), { kind: 'price', price: '1.20', from: '0' });
    strict_1.default.deepEqual(pick('-1'), { kind: 'none' }, 'below the first band');
});
(0, node_test_1.default)('the rows of the record’s own keys are its sheet: another zone or sheet is never read', () => {
    strict_1.default.deepEqual(pick('150', 'Z2'), {
        kind: 'price',
        price: '2.00',
        from: '0',
    });
    strict_1.default.deepEqual(pick('150', 'Z1', 'B'), {
        kind: 'price',
        price: '0.80',
        from: '100',
    });
    strict_1.default.deepEqual(pick('150', 'Z3'), { kind: 'none' }, 'no rows for zone Z3');
    // Numbers match exactly, whatever their written scale; empty never matches.
    const numeric = [row('0', '5', '1.50'), row('0', '7', null)];
    strict_1.default.deepEqual((0, document_generation_js_1.selectBand)(numeric, ['1.5'], [true], '3'), {
        kind: 'price',
        price: '5',
        from: '0',
    });
    strict_1.default.deepEqual((0, document_generation_js_1.selectBand)(numeric, ['1.5'], [false], '3'), {
        kind: 'none',
    });
});
(0, node_test_1.default)('two bands starting at the same value, a band with no start and a band with no price are named, never guessed', () => {
    strict_1.default.deepEqual((0, document_generation_js_1.selectBand)([row('0', '1'), row('10', '2'), row('10.0', '3')], [], [], '12'), { kind: 'twice', from: '10' });
    strict_1.default.deepEqual((0, document_generation_js_1.selectBand)([row('0', '1'), row('10', '2'), row('10', '3')], [], [], '5'), { kind: 'price', price: '1', from: '0' }, 'a duplicate above the value does not matter');
    strict_1.default.deepEqual((0, document_generation_js_1.selectBand)([row(null, '1')], [], [], '5'), {
        kind: 'noStart',
    });
    strict_1.default.deepEqual((0, document_generation_js_1.selectBand)([row('0', null)], [], [], '5'), {
        kind: 'noPrice',
        from: '0',
    });
    strict_1.default.equal((0, document_generation_js_1.compareDecimal)('10.10', '10.1'), 0);
    strict_1.default.equal((0, document_generation_js_1.compareDecimal)('-0.5', '0'), -1);
    strict_1.default.equal((0, document_generation_js_1.compareDecimal)('1e3', '1'), undefined);
});
(0, node_test_1.default)('a lookup without a band takes the one row whose keys equal the record’s; none, two or no value are named', () => {
    const rows = [
        row(null, '9', 'acme'),
        row(null, '7', 'beta'),
        row(null, null, 'gamma'),
    ];
    strict_1.default.deepEqual((0, document_generation_js_1.selectRow)(rows, ['acme'], [false]), {
        kind: 'price',
        price: '9',
        from: '',
    });
    strict_1.default.deepEqual((0, document_generation_js_1.selectRow)(rows, ['delta'], [false]), { kind: 'none' });
    strict_1.default.deepEqual((0, document_generation_js_1.selectRow)([...rows, row(null, '8', 'acme')], ['acme'], [false]), {
        kind: 'twice',
        from: '',
    });
    strict_1.default.deepEqual((0, document_generation_js_1.selectRow)(rows, ['gamma'], [false]), {
        kind: 'noPrice',
        from: '',
    });
});
(0, node_test_1.default)('two sources on one rate table are read under their own read shape, never the table alone', () => {
    const [shipment, , , express] = sources.map((src) => src.price.lookups?.[0]);
    const declared = (l) => ({
        tableEntityId: String(l.table),
        valueFieldId: String(l.value),
        band: { fromFieldId: String(l.from) },
        match: l.match.map((m) => ({
            tableKey: String(m.table),
            recordKey: String(m.record),
        })),
    });
    strict_1.default.equal(shipment.table, express.table, 'one table');
    strict_1.default.notEqual((0, document_generation_js_1.lookupReadKey)(declared(shipment)), (0, document_generation_js_1.lookupReadKey)(declared(express)), 'another price column and other keys are another read');
    strict_1.default.equal((0, document_generation_js_1.lookupReadKey)(declared(shipment)), (0, document_generation_js_1.lookupReadKey)({
        ...declared(shipment),
        band: {
            fromFieldId: String(shipment.from),
            measureFieldId: f('shipment_weight'),
        },
    }), 'the record side does not change what is read from a row');
});
// ----------------------------------------------------------------- binding
(0, node_test_1.default)('a collect button over a rate-table band, a meter delta and two formulas applies and compiles at the rated reader rung', () => {
    const outcome = apply((0, rated_fixture_js_1.collectRated)(), types);
    strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
    const [declared] = (0, document_generation_js_1.documentGenerationsOf)((0, index_js_1.normalizeApplicationPackage)(outcome.authored));
    strict_1.default.ok(declared?.target.kind === 'collect');
    strict_1.default.deepEqual(declared.target.sources[0].price, {
        kind: 'calculated',
        expression: { kind: 'field', fieldId: f('freight_rate_per_kg') },
        lookups: [
            {
                tableEntityId: r.freightRate,
                valueFieldId: f('freight_rate_per_kg'),
                band: { fromFieldId: f('freight_rate_from_weight') },
                match: [
                    { tableKey: f('freight_rate_zone'), recordKey: f('shipment_zone') },
                    {
                        tableKey: f('freight_rate_sheet'),
                        recordKey: f('shipment_sheet'),
                    },
                ],
            },
        ],
    });
    strict_1.default.equal(declared.target.sources[1].price.lookups[0].band.measureFieldId, f('trip_miles'));
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(outcome.authored, outcome.permissionBindings);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? null : compiled));
    strict_1.default.ok(document_generation_js_1.DOCGEN_RATED_SURFACE_READER > document_generation_js_1.DOCGEN_COLLECT_SURFACE_READER);
    strict_1.default.equal(reader_rungs_js_1.SURFACE_READER_RUNGS.DOCGEN_RATED_SURFACE_READER, document_generation_js_1.DOCGEN_RATED_SURFACE_READER);
});
(0, node_test_1.default)('each band refusal is a plain sentence from the shared binder', () => {
    const cases = [
        [
            withBand({ table: r.invoiceLines }),
            /Choose a record type you built as the rate table of Shipment\./u,
        ],
        [
            withBand({ table: r.invoice }),
            /Choose a record type you built as the rate table of Shipment\./u,
        ],
        [
            withBand({
                table: r.shipment,
                from: f('shipment_weight'),
                value: f('shipment_weight'),
                match: undefined,
            }),
            /Choose a record type you built as the rate table of Shipment\./u,
        ],
        [
            withBand({ from: f('freight_rate_zone') }),
            /Choose a number of Freight rate where each band starts\./u,
        ],
        [
            withBand({ value: f('freight_rate_from_weight') }),
            /Choose another number of Freight rate for the price\./u,
        ],
        [
            withBand({ value: f('freight_rate_name') }),
            /Choose a number or amount of Freight rate for the price\./u,
        ],
        [
            withBand({ from: undefined, match: undefined }),
            /Match Freight rate on a value of Shipment, or choose where each band starts\./u,
        ],
        [
            withPrice({
                expression: { kind: 'field', fieldId: f('shipment_zone') },
            }),
            /The price formula of Shipment reads a value that is not a stored number of Shipment\./u,
        ],
        [
            withPrice({
                expression: { kind: 'field', fieldId: f('shipment_weight') },
                lookups: sources[0].price.lookups,
            }),
            /The price formula of Shipment looks a value up it never reads; read it or remove the lookup\./u,
        ],
        [
            withPrice({
                expression: {
                    kind: 'arithmetic',
                    operator: 'add',
                    left: { kind: 'field', fieldId: f('freight_rate_per_kg') },
                    right: { kind: 'field', fieldId: f('freight_rate_per_kg') },
                },
                lookups: [
                    ...sources[0].price.lookups,
                    ...sources[0].price.lookups,
                ],
            }),
            /The price formula of Shipment looks the same value up twice; look it up once\./u,
        ],
        [
            withPrice({
                expression: [1, 2, 3, 4, 5].reduce((term) => ({
                    kind: 'arithmetic',
                    operator: 'add',
                    left: term,
                    right: { kind: 'decimalLiteral', value: '1' },
                }), { kind: 'field', fieldId: f('shipment_weight') }),
            }),
            /The price formula of Shipment nests more than 4 levels; put part of it in a calculated field of Shipment\./u,
        ],
        // RATED-SOURCES-2: a number read through a link of the record.
        [
            withPrice({
                expression: {
                    kind: 'path',
                    relationIds: [r.shipmentClient],
                    fieldId: f('client_name'),
                },
            }),
            /The price formula of Shipment reads a value that is not a stored number of the record it links to\./u,
        ],
        [
            withPrice({
                expression: {
                    kind: 'path',
                    relationIds: [r.rentalClient],
                    fieldId: f('client_discount_percent'),
                },
            }),
            /The price formula of Shipment reads through a link Shipment does not have\./u,
        ],
        [
            withPrice({
                expression: {
                    kind: 'arithmetic',
                    operator: 'add',
                    left: {
                        kind: 'path',
                        relationIds: [r.shipmentClient],
                        fieldId: f('client_discount_percent'),
                    },
                    right: { kind: 'field', fieldId: f('client_discount_percent') },
                },
            }),
            /The price formula of Shipment reads one value two ways; read it once\./u,
        ],
        [
            withBand({ on: f('shipment_zone') }),
            /Choose a number of Shipment that picks its band\./u,
        ],
        [
            withBand({
                match: [
                    { table: f('freight_rate_zone'), record: f('shipment_weight') },
                ],
            }),
            /Freight rate and Shipment are matched on values of different kinds\./u,
        ],
        [
            withBand({
                match: [
                    { table: f('freight_rate_zone'), record: f('shipment_zone') },
                    { table: f('freight_rate_zone'), record: f('shipment_sheet') },
                ],
            }),
            /Freight rate is matched on one field twice; name it once\./u,
        ],
        [
            withBand({
                match: [{ table: f('freight_rate_zone'), record: r.shipmentClient }],
            }),
            /Freight rate and Shipment are matched on values of different kinds\./u,
        ],
        [
            withBand({
                match: [{ table: f('time_entry_hours'), record: f('shipment_zone') }],
            }),
            /Choose a text, number or link of Freight rate to match on\./u,
        ],
    ];
    for (const [member, expected] of cases) {
        const said = refusal(member);
        strict_1.default.ok(said.startsWith(`${code}: `), said);
        strict_1.default.match(said, expected);
    }
});
(0, node_test_1.default)('the preview names the rate table, its keys, the band rule and that an issued invoice is never repriced', () => {
    const outcome = apply((0, rated_fixture_js_1.collectRated)(), types);
    strict_1.default.ok(outcome.status === 'applied');
    const text = customization.renderReleaseDiff({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(types),
        to: (0, index_js_1.normalizeApplicationPackage)(outcome.authored),
        storage: [],
    }).text;
    strict_1.default.match(text, /“Weight” × the price \[Per kg of Freight rate\], where \[Per kg of Freight rate\] is the “Per kg” of the “Freight rate” row whose “Zone” is its “Zone” and “Sheet” is its “Sheet” with the largest “From weight” at or below its quantity/u);
    strict_1.default.match(text, /with the largest “From miles” at or below its “Miles”/u);
    // RATED-SOURCES-2: the customer's discount is read through the link at
    // each press, and the preview says so.
    strict_1.default.match(text, /“Billable days” × the price round\(\[Base rate\] \* \(1 - \[Client\]\.\[Discount percent\] \* 0\.01\), 2, half_even\); \[Client\]\.\[Discount percent\] is read from the linked record at each press \(not when the billed record was last saved\): a draft follows it until it is issued, and an issued invoice never reprices/u);
    strict_1.default.match(text, /a value on a band's edge takes the band that starts there/u);
    strict_1.default.match(text, /an issued invoice never reprices/u);
    strict_1.default.match(text, /every live row of the table counts, whatever its state, and a plain-number rate is billed in the record's currency/u);
    strict_1.default.match(text, /“Weight” × the price \[Express per kg of Freight rate\], where \[Express per kg of Freight rate\] is the “Express per kg” of the “Freight rate” row whose “Sheet” is its “Service” and “Zone” is its “Zone”/u);
});
// --------------------------------------------- one billing path per type
/**
 * RATED-SOURCES-2 (review: the guard the STOP rests on had no test): a
 * record type billed by a rate plan or a Bill button is never also a collect
 * source, in either order. A real bindRatePlan binds Shipment on two logical
 * date-times; the Bill button bills its line table onto the invoice.
 */
const startsAt = 'northstar.app:field.custom_shipment_starts_at';
const planSteps = (billedType = r.shipment) => {
    const local = billedType.split('custom_')[1];
    const start = `northstar.app:field.custom_${local}_starts_at`;
    const end = `northstar.app:field.custom_${local}_ends_at`;
    return [
        ...[
            [start, 'Starts at'],
            [end, 'Ends at'],
        ].map(([fieldId, label]) => ({
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: { kind: 'tenantRecordType', recordTypeId: billedType },
            fieldId,
            label,
            required: false,
            zoneSource: { kind: 'perRecordIana', version: 'v1' },
        })),
        {
            kind: 'addRatePlanVersion',
            schemaVersion: 'v6',
            ratePlan: {
                schemaVersion: 'v6',
                id: 'hire',
                version: '1',
                currency: 'CAD',
                serviceUnit: 'hire',
                schedule: { kind: 'onServiceEnd' },
                slots: [{ kind: 'money', id: 'daily', currency: 'CAD', scale: 2 }],
                components: [
                    {
                        id: 'time',
                        kind: 'time',
                        base: 'serviceInterval',
                        stage: 'beforeMinimum',
                        taxClassification: 'standard',
                        rates: { day: 'daily' },
                    },
                ],
            },
        },
        {
            kind: 'bindRatePlan',
            schemaVersion: 'v6',
            plan: { id: 'hire', version: '1' },
            billedType,
            roles: {
                customer: `northstar.app:relation.custom_${local}_client`,
                currency: f(`${local}_currency`),
                start,
                end,
                zone: 'America/Edmonton',
            },
            source: { kind: 'agreedInterval' },
        },
    ];
};
const shipmentLines = {
    kind: 'addLineTable',
    entity: r.shipment,
    label: 'Lines',
    fields: [
        { label: 'Description', type: 'text' },
        {
            label: 'Charge',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
        { label: 'Done on', type: 'date' },
    ],
};
const billShipment = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Bill shipment',
    source: r.shipment,
    gate: { states: [r.state('shipment_done')] },
    target: {
        kind: 'bill',
        document: r.invoice,
        counterparty: r.shipmentClient,
        currency: { fieldId: f('shipment_currency') },
        lines: {
            kind: 'relation',
            relation: 'northstar.app:relation.custom_shipment_lines_parent',
            amount: f('shipment_lines_charge'),
            role: { roleId: 'northstar.ledger:role.revenue' },
        },
        earned: { kind: 'field', fieldId: f('shipment_lines_done_on') },
    },
};
/** Apply members in order; the first refusal's sentence, or the package. */
const applyAll = (members) => {
    let on = types;
    for (const member of members) {
        const outcome = apply(member, on);
        if (outcome.status !== 'applied')
            return outcome.status === 'refused' ? outcome.message : outcome.status;
        on = outcome.authored;
    }
    return on;
};
const problems = (authored) => (0, document_generation_js_1.documentGenerationProblems)((0, index_js_1.normalizeApplicationPackage)(authored)).map((p) => p.message);
const billedByPlan = 'Shipment is billed by a rate plan already; bill it one way.';
const collectedAlready = 'Shipment is collected by Collect billable already; bill it one way.';
(0, node_test_1.default)('a type billed by a rate plan on logical date-times is never a collect source, in either order', () => {
    // Rate plan first, then collect: the collect is refused.
    const planned = applyAll(planSteps());
    strict_1.default.ok(typeof planned !== 'string', String(planned));
    const plan = planned.billingPlans.find((p) => p.id === 'hire');
    strict_1.default.equal(plan.bindings
        .agreedInterval.startFieldId, startsAt, 'bindRatePlan writes the agreed interval: its start is the logical date-time');
    strict_1.default.equal(refusalOn((0, rated_fixture_js_1.collectRated)(), planned), `${code}: ${billedByPlan}`);
    // Collect first, then the rate plan: bindRatePlan is refused.
    strict_1.default.equal(applyAll([(0, rated_fixture_js_1.collectRated)(), ...planSteps()]), collectedAlready, 'bindRatePlan refuses a type a collect button already bills');
    // The whole-package check the compiler runs (compiler.ts) refuses both
    // on one package, whichever was declared first.
    const collected = applyAll([(0, rated_fixture_js_1.collectRated)(), ...planSteps().slice(0, 3)]);
    strict_1.default.ok(typeof collected !== 'string', String(collected));
    const both = structuredClone(collected);
    both.billingPlans.find((p) => p.id === 'hire').bindings =
        plan.bindings;
    strict_1.default.deepEqual(problems(both), [billedByPlan]);
    // A plan on a type no collect names leaves the collect alone.
    const elsewhere = applyAll([...planSteps(r.delivery), (0, rated_fixture_js_1.collectRated)()]);
    strict_1.default.ok(typeof elsewhere !== 'string', String(elsewhere));
    strict_1.default.deepEqual(problems(elsewhere), []);
});
(0, node_test_1.default)('a type billed by a rate plan on booking possession is never a collect source, in either order', () => {
    // A real possession binding (the billing-drafts world): bindRatePlan
    // writes the agreed interval for booking possession too, and the guard
    // reads only that; its arrears source is the booking evidence.
    const possession = (0, billing_drafts_fixture_js_1.billingDraftsAuthored)({ possession: {} }).authored.billingPlans.find((p) => p.bindings).bindings;
    strict_1.default.equal(possession.arrearsSource.kind, 'evidenceQuery');
    strict_1.default.ok(possession.agreedInterval.startFieldId);
    const planned = applyAll(planSteps());
    strict_1.default.ok(typeof planned !== 'string', String(planned));
    const plan = planned.billingPlans.find((p) => p.id === 'hire');
    plan.bindings = {
        ...plan.bindings,
        arrearsSource: possession.arrearsSource,
    };
    strict_1.default.equal(refusalOn((0, rated_fixture_js_1.collectRated)(), planned), `${code}: ${billedByPlan}`);
    const collected = applyAll([(0, rated_fixture_js_1.collectRated)(), ...planSteps().slice(0, 3)]);
    strict_1.default.ok(typeof collected !== 'string', String(collected));
    collected.billingPlans.find((p) => p.id === 'hire').bindings =
        plan.bindings;
    strict_1.default.deepEqual(problems(collected), [billedByPlan]);
});
(0, node_test_1.default)('a type a Bill button bills is never a collect source, in either order', () => {
    const billed = applyAll([shipmentLines, billShipment]);
    strict_1.default.ok(typeof billed !== 'string', String(billed));
    strict_1.default.equal(refusalOn((0, rated_fixture_js_1.collectRated)(), billed), `${code}: Shipment is billed by Bill shipment already; bill it one way.`);
    strict_1.default.equal(applyAll([shipmentLines, (0, rated_fixture_js_1.collectRated)(), billShipment]), collectedAlready, 'the Bill button refuses a type a collect button already bills');
    strict_1.default.deepEqual(problems(billed), [], 'the Bill button alone binds');
});
// ------------------------------------------- one catalog: form and drafter
(0, node_test_1.default)('the Customize form and the AI drafter draft the same collect member from the one catalog', () => {
    const [target] = (0, collect_draft_js_1.collectTargets)(types);
    strict_1.default.ok(target, 'the invoice is listed');
    strict_1.default.equal(target.invoice, r.invoice);
    const shipment = target.records.find((x) => x.entity === r.shipment);
    const trip = target.records.find((x) => x.entity === r.trip);
    const rental = target.records.find((x) => x.entity === r.rental);
    strict_1.default.ok(trip.numbers.some((n) => n.id === f('trip_miles')), 'a formula is a listed quantity');
    strict_1.default.ok(rental.numbers.some((n) => n.id === f('rental_day_price')), 'a formula is a listed price');
    const freight = target.tables.find((x) => x.entity === r.freightRate);
    strict_1.default.ok(freight.keys.some((k) => k.id === f('freight_rate_sheet') && k.kind === 'text'));
    strict_1.default.ok(shipment.keys.some((k) => k.id === f('shipment_zone')));
    // The form: what a person submits for the three record types.
    const html = (0, customize_collect_form_js_1.collectForms)([target]);
    strict_1.default.match(html, /Collect billable records onto Invoice/u);
    strict_1.default.match(html, /Rate table Freight rate: Per kg \(read as \[Per kg of Freight rate\]\)/u);
    const form = {
        collectInvoice: r.invoice,
        label: 'Collect billable',
        'period from': f('invoice_period_from'),
        'period to': f('invoice_period_to'),
    };
    sources.forEach((src, k) => {
        const p = `src${String(k)} `;
        form[`${p}entity`] = src.entity;
        form[`${p}customer`] = src.counterparty;
        form[`${p}currency`] = src.currency.fieldId;
        form[`${p}state ${src.states[0]}`] = src.states[0];
        form[`${p}earned`] = src.earned;
        form[`${p}quantity`] = `field|${src.quantity.fieldId}`;
        const price = src.price;
        if ('expression' in price) {
            form[`${p}price`] = 'formula';
            (price.lookups ?? []).forEach((l, i) => {
                const q = `${p}lookup${String(i)} `;
                form[`${q}value`] = `${String(l.table)}|${String(l.value)}`;
                if (l.from)
                    form[`${q}from`] = `${String(l.table)}|${String(l.from)}`;
                if (l.on)
                    form[`${q}on`] = String(l.on);
                (l.match ?? []).forEach((m, j) => {
                    form[`${q}match${String(j)} table`] =
                        `${String(l.table)}|${String(m.table)}`;
                    form[`${q}match${String(j)} record`] = String(m.record);
                });
            });
            // The shipment's and the rental's formulas are typed (the rental's
            // reads its client's discount through the link); the others take the
            // one lookup.
            if (k === 0)
                form[`${p}formula`] = '[Per kg of Freight rate]';
            if (src.entity === r.rental)
                form[`${p}formula`] = rated_fixture_js_1.RENTAL_PRICE_FORMULA;
        }
        else if ('via' in price)
            form[`${p}price`] = `via|${String(price.via)}|${String(price.fieldId)}`;
        else
            form[`${p}price`] = `field|${String(price.fieldId)}`;
        form[`${p}role`] = src.roleId;
        form[`${p}copy0 from`] = src.copy[0].from;
        form[`${p}copy0 to`] = src.copy[0].to;
    });
    for (const [key, value] of Object.entries(form))
        if (!key.endsWith(' formula') && value !== 'Collect billable')
            strict_1.default.ok(html.includes(`value="${value}"`), `the form offers ${value}`);
    const fromForm = (0, collect_draft_js_1.draftCollect)([target], 'Collect billable', (0, customize_collect_form_js_1.collectSubmission)(form, [target]), types);
    const expected = customization.DeclareDocumentGenerationSchema.parse((0, rated_fixture_js_1.collectRated)());
    strict_1.default.deepEqual(fromForm, expected, 'the form drafts the member');
    // The drafter: the same choice under `collect`, by the same builder.
    const fromDrafter = customization.draftDocumentGenerationFromInput({ collect: [target] }, {
        kind: 'declareDocumentGeneration',
        label: 'Collect billable',
        collect: (0, customize_collect_form_js_1.collectSubmission)(form, [target]),
    });
    strict_1.default.deepEqual(fromDrafter, expected, 'the drafter drafts the same member');
    strict_1.default.equal(apply(fromDrafter, types).status, 'applied');
    // Anything not listed is refused before apply.
    strict_1.default.throws(() => (0, collect_draft_js_1.draftCollect)([target], 'x', {
        ...(0, customize_collect_form_js_1.collectSubmission)(form, [target]),
        sources: [
            {
                ...(0, customize_collect_form_js_1.collectSubmission)(form, [target]).sources[0],
                entity: r.client,
            },
        ],
    }), /Choose listed record types to collect onto Invoice/u);
    strict_1.default.throws(() => customization.draftDocumentGenerationFromInput({ collect: [target] }, {
        kind: 'declareDocumentGeneration',
        label: 'x',
        collect: (0, customize_collect_form_js_1.collectSubmission)(form, [target]),
        billMapping: 'k',
    }), /A collect button has only kind, label and collect/u);
});
(0, node_test_1.default)('the drafter is told about collect and steers new rate billing from bindRatePlan to it; no new exception', () => {
    const generation = customization.DRAFTER_KINDS.declareDocumentGeneration;
    strict_1.default.match(generation.guidance, /set only label and collect/u);
    strict_1.default.match(generation.guidance, /lookups in a listed rate table/u);
    strict_1.default.match(generation.guidance, /A band, a zone, a weight break or a customer rate is a lookup, never a separate kind\./u);
    strict_1.default.match(customization.DRAFTER_KINDS.bindRatePlan.guidance, /draft declareDocumentGeneration with collect instead/u);
    strict_1.default.equal(customization.DRAFTER_EXCEPTIONS.declareDocumentGeneration, undefined);
    strict_1.default.match(customization.describeDrafterKind('declareDocumentGeneration'), /collect\?: \{invoice: /u);
});
