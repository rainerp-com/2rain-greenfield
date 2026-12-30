"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-344 (estimate 336 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const billing_js_1 = require("../../packages/compiler/src/billing.js");
const billing_js_2 = require("../../packages/canonical-model/src/billing.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const helpers_js_1 = require("../compiler/helpers.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const archived_billing_probes_js_1 = require("../helpers/archived-billing-probes.js");
const billing_terms_suite_js_1 = require("../helpers/billing-terms-suite.js");
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
(0, node_test_1.default)('period meter bindings require distinct selected boundaries, canonical units and a single stream', () => {
    const { bytes } = (0, billing_terms_suite_js_1.billingFixture)('arrears');
    const pkg = (0, index_js_1.parseNormalizedApplicationPackageJson)(bytes);
    strict_1.default.ok(pkg.languageVersion === 'v6');
    const rate = pkg.billingPlans[0];
    const bindings = rate.bindings;
    const meter = bindings.arrearsSource;
    strict_1.default.ok(meter?.kind === 'periodMeter');
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(pkg), undefined);
    const selected = pkg.fields.find((f) => f.fieldId === meter.closingReadingFieldId);
    const quantity = selected.fieldType;
    strict_1.default.ok(quantity.kind === 'quantityFieldType');
    for (const fieldType of [
        {
            ...quantity,
            baseUnit: {
                ...quantity.baseUnit,
                targetId: index_js_1.CanonicalIdSchema.parse((0, billing_terms_suite_js_1.id)('capability.other_unit')),
            },
        },
        { ...quantity, scale: 10 },
        { ...quantity, precision: 21 },
    ]) {
        strict_1.default.equal((0, billing_js_1.billingBindingProblem)({
            ...pkg,
            fields: pkg.fields.map((f) => f.fieldId === selected.fieldId ? { ...f, fieldType } : f),
        }), 'BILLING_METER_SOURCE_REQUIRED');
    }
    // A meter source rates usage only: no time component, and its allowance is
    // granted per invoice cycle (BILLING-1.md finding 3).
    const [overage] = rate.components;
    strict_1.default.ok(overage?.kind === 'meter');
    for (const [reason, components] of [
        [
            'a meter source has no time component',
            [
                overage,
                {
                    id: 'time',
                    kind: 'time',
                    stage: 'beforeMinimum',
                    taxClassification: 'untaxed',
                    base: 'serviceInterval',
                    rates: { day: 'rate' },
                    minimumScope: 'perEnrollment',
                    partialTime: 'wholeStarted',
                },
            ],
        ],
        [
            'a meter source has no per-quantity fee',
            [
                overage,
                {
                    id: 'seat_fee',
                    kind: 'fixed',
                    base: 'enrollment',
                    stage: 'afterCapBeforeTax',
                    taxClassification: 'untaxed',
                    amount: 'included',
                    perQuantity: true,
                    occurrence: { kind: 'oneOff', at: 'serviceStart' },
                },
            ],
        ],
        [
            'a meter source uses a per-cycle allowance',
            [
                {
                    ...overage,
                    allowanceBasis: { kind: 'perPricingWindow', quantity: 'included' },
                },
            ],
        ],
    ])
        strict_1.default.equal((0, billing_js_1.billingBindingProblem)({
            ...pkg,
            billingPlans: [
                {
                    ...rate,
                    components: components,
                },
            ],
        }), 'BILLING_METER_SOURCE_REQUIRED', reason);
    for (const wrong of [
        { openingReadingFieldId: meter.closingReadingFieldId },
        { closingReadingFieldId: billing_terms_suite_js_1.notesField },
        { closingInstantFieldId: billing_terms_suite_js_1.proposalField },
        { unit: 'other' },
        { streamId: 'other' },
    ]) {
        const declared = {
            ...rate,
            bindings: { ...bindings, arrearsSource: { ...meter, ...wrong } },
        };
        strict_1.default.equal((0, billing_js_1.billingBindingProblem)({ ...pkg, billingPlans: [declared] }), 'BILLING_METER_SOURCE_REQUIRED');
    }
});
(0, node_test_1.default)('BILLING-G8: meter readings beside an interval bind selected quantity and instant pairs on the billed record', () => {
    const { bytes } = (0, billing_terms_suite_js_1.billingFixture)('arrears');
    const pkg = (0, index_js_1.parseNormalizedApplicationPackageJson)(bytes);
    strict_1.default.ok(pkg.languageVersion === 'v6');
    const rate = pkg.billingPlans[0];
    const meter = rate.bindings.arrearsSource;
    strict_1.default.ok(meter?.kind === 'periodMeter');
    const readings = (pairs, unit = meter.unit) => ({
        ...rate,
        bindings: {
            ...rate.bindings,
            arrearsSource: { kind: 'agreedInterval' },
            meterReadings: [
                {
                    streamId: meter.streamId,
                    unit,
                    readings: pairs.map(([readingFieldId, instantFieldId]) => ({
                        readingFieldId,
                        instantFieldId,
                    })),
                },
            ],
        },
    });
    const problem = (plan) => (0, billing_js_1.billingBindingProblem)({ ...pkg, billingPlans: [plan] });
    const out = [
        meter.openingReadingFieldId,
        meter.openingInstantFieldId,
    ];
    const back = [
        meter.closingReadingFieldId,
        meter.closingInstantFieldId,
    ];
    // A meter beside an agreed interval is admitted with its readings...
    strict_1.default.equal(problem(readings([out, back])), undefined);
    strict_1.default.equal(problem(readings([out])), undefined);
    // ...and refused without them, as before.
    strict_1.default.equal(problem({
        ...rate,
        bindings: {
            ...rate.bindings,
            arrearsSource: { kind: 'agreedInterval' },
        },
    }), 'BILLING_SOURCE_FIELDS_REQUIRED');
    for (const [reason, plan] of [
        ['a reused field', readings([out, [back[0], out[1]]])],
        ['an instant as the reading', readings([[out[1], out[1]]])],
        ['a reading as the instant', readings([[out[0], back[0]]])],
        ['an unselected text field', readings([[billing_terms_suite_js_1.notesField, out[1]]])],
        ['another unit', readings([out], 'other')],
        [
            'beside a period meter',
            {
                ...readings([out]),
                bindings: { ...readings([out]).bindings, arrearsSource: meter },
            },
        ],
    ])
        strict_1.default.equal(problem(plan), 'BILLING_METER_SOURCE_REQUIRED', reason);
    // Under service use the return moves and the agreed end does not: a
    // reading stamped with the agreed end field refuses (build review
    // finding 4). The start field passes on to the evidence checks.
    const used = (pairs) => {
        const plan = readings(pairs);
        return {
            ...plan,
            bindings: {
                ...plan.bindings,
                arrearsSource: {
                    kind: 'evidenceQuery',
                    queryId: billing_terms_suite_js_1.usageQuery,
                    protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
                    subjectId: billing_terms_suite_js_1.trackedSlot,
                    earlyReturn: { bill: 'actualEnd' },
                },
            },
        };
    };
    strict_1.default.equal(back[1], rate.bindings.agreedInterval.endFieldId);
    strict_1.default.equal(problem(used([out, back])), 'BILLING_METER_SOURCE_REQUIRED');
    strict_1.default.equal(problem(used([out])), 'BILLING_EVIDENCE_SOURCE_REQUIRED');
});
const withoutStockNumbers = (value) => JSON.parse(JSON.stringify(value, (_key, part) => {
    const input = part;
    if (input?.presentation?.kind !== 'stockNumbers')
        return part;
    return { ...input, presentation: undefined };
}));
(0, node_test_1.default)('each arrears source kind compiles at the arrears reader with the cycle calculation, and absence keeps the allocation reader', () => {
    const family = index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest;
    const authored = { ...customization_fixture_js_1.firstPartyAuthored };
    delete authored.staffRoles;
    // LOT-SERIAL-2: the shipped stock screens take lot and serial numbers, which
    // has a newer reader than any billing one. Without that input the base says
    // again what each billing source asks for by itself.
    authored.surfaces = withoutStockNumbers(authored.surfaces);
    const billingBase = { ...billing_terms_suite_js_1.currentBase, authored };
    const surface = (mode) => {
        const { compiled } = (0, billing_terms_suite_js_1.compileBillingFixture)(mode, billingBase);
        strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.diagnostics));
        return {
            reader: compiled.bundle.releaseManifest.projections.find((p) => p.familyId === family).requiredRuntimeCapability.minimumVersion,
            calculation: (0, helpers_js_1.projectionPayload)(compiled, family).billingCalculationVersion,
        };
    };
    // The first-party base carries its own surface floor (main's company access
    // and report readers). An unsourced plan raises it to no more than the
    // allocation reader; every arrears source raises it to the arrears reader.
    const baseFloor = surface('declaration').reader;
    strict_1.default.ok(baseFloor < billing_js_2.BILLING_ARREARS_READER);
    strict_1.default.deepEqual(surface('bound'), {
        reader: Math.max(billing_js_2.BILLING_ALLOCATION_READER, baseFloor),
        calculation: billing_js_2.BILLING_CALCULATION_VERSION,
    });
    // The reader-45 Booking declaration keeps its reader and calculation
    // through the replay rule; the protocol form takes the rules reader.
    for (const mode of ['interval', 'arrears', 'booking']) {
        strict_1.default.deepEqual(surface(mode), {
            reader: billing_js_2.BILLING_ARREARS_READER,
            calculation: billing_js_2.BILLING_CYCLE_CALCULATION,
        }, mode);
    }
    strict_1.default.deepEqual(surface('evidence'), {
        reader: billing_js_2.BILLING_RULES_READER,
        calculation: billing_js_2.BILLING_RULES_CALCULATION,
    });
    // Per-component timing takes the timing reader and calculation v5.
    strict_1.default.deepEqual(surface('advance'), {
        reader: billing_js_2.BILLING_TIMING_READER,
        calculation: billing_js_2.BILLING_TIMING_CALCULATION,
    });
    const pkg = (0, index_js_1.parseNormalizedApplicationPackageJson)((0, billing_terms_suite_js_1.billingFixture)('interval').bytes);
    strict_1.default.ok(pkg.languageVersion === 'v6');
    const rate = pkg.billingPlans[0];
    strict_1.default.deepEqual(rate.bindings.arrearsSource, { kind: 'agreedInterval' });
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(pkg), undefined);
    const metered = {
        ...rate,
        components: [
            ...rate.components,
            {
                id: 'overage',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                streamId: 'copies',
                unit: 'copy',
                overageRate: 'daily',
                allowanceProration: 'none',
                allowanceBasis: { kind: 'perCycle', quantity: 'daily' },
            },
        ],
    };
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)({ ...pkg, billingPlans: [metered] }), 'BILLING_SOURCE_FIELDS_REQUIRED');
    strict_1.default.ok(billing_js_2.BillingPlanSchema.safeParse(billing_terms_suite_js_1.plan).success);
    for (const arrearsSource of [
        { kind: 'advance' },
        { kind: 'agreedInterval', queryId: billing_terms_suite_js_1.usageQuery },
    ]) {
        strict_1.default.equal(billing_js_2.BillingPlanSchema.safeParse({
            ...billing_terms_suite_js_1.plan,
            bindings: { ...billing_terms_suite_js_1.plan.bindings, arrearsSource },
        }).success, false, JSON.stringify(arrearsSource));
    }
});
(0, node_test_1.default)('the plan binds its customer and currency by declared role, not by field name', () => {
    const pkg = (0, index_js_1.parseNormalizedApplicationPackageJson)((0, billing_terms_suite_js_1.billingFixture)('bound').bytes);
    strict_1.default.ok(pkg.languageVersion === 'v6');
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(pkg), undefined);
    // A second business names the same roles differently.
    const holder = (0, billing_terms_suite_js_1.id)('field.sales_order_account_holder');
    const billed = (0, billing_terms_suite_js_1.id)('field.sales_order_billing_currency');
    const renamed = JSON.parse(JSON.stringify(pkg)
        .replaceAll(`"${(0, billing_terms_suite_js_1.id)('field.sales_order_customer_party_id')}"`, `"${holder}"`)
        .replaceAll(`"${(0, billing_terms_suite_js_1.id)('field.sales_order_currency')}"`, `"${billed}"`));
    const rate = renamed.billingPlans[0];
    strict_1.default.equal(rate.bindings.agreedInterval.customerFieldId, holder);
    strict_1.default.equal(rate.bindings.agreedInterval.currencyFieldId, billed);
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(renamed), undefined);
    const bind = (roles) => (0, billing_js_1.billingBindingProblem)({
        ...renamed,
        billingPlans: [
            {
                ...rate,
                bindings: {
                    ...rate.bindings,
                    agreedInterval: { ...rate.bindings.agreedInterval, ...roles },
                },
            },
        ],
    });
    // Optional free text cannot carry either role, a currency holds one ISO
    // code, and one field cannot carry both roles.
    for (const [reason, roles] of [
        ['optional notes cannot be the customer', { customerFieldId: billing_terms_suite_js_1.notesField }],
        ['optional notes cannot be the currency', { currencyFieldId: billing_terms_suite_js_1.notesField }],
        [
            'a currency holds one three-letter code',
            { customerFieldId: billed, currencyFieldId: holder },
        ],
        [
            'one field cannot carry both roles',
            { customerFieldId: billed, currencyFieldId: billed },
        ],
    ])
        strict_1.default.equal(bind(roles), 'BILLING_SOURCE_FIELDS_REQUIRED', reason);
    // The refusal of notes is its optional declaration: the same selected field
    // declared required would carry the customer role.
    const declaredRequired = {
        ...renamed,
        fields: renamed.fields.map((f) => f.fieldId === billing_terms_suite_js_1.notesField ? { ...f, presence: 'required' } : f),
        billingPlans: [
            {
                ...rate,
                bindings: {
                    ...rate.bindings,
                    agreedInterval: {
                        ...rate.bindings.agreedInterval,
                        customerFieldId: billing_terms_suite_js_1.notesField,
                    },
                },
            },
        ],
    };
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(declaredRequired), undefined);
});
(0, node_test_1.default)('a released tracked slot and its scoped usage query must agree with the billing plan', () => {
    strict_1.default.ok((0, billing_terms_suite_js_1.release)('booking'));
    (0, billing_terms_suite_js_1.release)('wrongSlot');
});
(0, node_test_1.default)('any read model implementing the service-use protocol is an evidence source, and its provider checks the subject', () => {
    for (const mode of ['evidence', 'booking']) {
        const pkg = (0, index_js_1.parseNormalizedApplicationPackageJson)((0, billing_terms_suite_js_1.billingFixture)(mode).bytes);
        strict_1.default.ok(pkg.languageVersion === 'v6');
        strict_1.default.equal((0, billing_js_1.billingBindingProblem)(pkg), undefined, mode);
        const usage = pkg.queries.find((q) => q.queryId === billing_terms_suite_js_1.usageQuery);
        strict_1.default.ok(usage.queryType === 'get' && usage.readModel);
        const model = usage.readModel;
        const withQuery = (change) => (0, billing_js_1.billingBindingProblem)({
            ...pkg,
            queries: pkg.queries.map((q) => q.queryId === billing_terms_suite_js_1.usageQuery ? { ...usage, ...change } : q),
        });
        const withSlot = (change) => (0, billing_js_1.billingBindingProblem)({
            ...pkg,
            operations: pkg.operations.map((o) => 'booking' in o && o.booking
                ? { ...o, booking: { ...o.booking, ...change } }
                : o),
        });
        const refusals = [
            // The declared protocol: a binding no provider implements is refused.
            [
                'the query implements the service-use protocol',
                withQuery({
                    readModel: {
                        ...model,
                        binding: index_js_1.CanonicalIdSchema.parse((0, billing_terms_suite_js_1.id)('protocol.unregistered')),
                    },
                }),
            ],
            [
                'the usage query is scoped to one company',
                withQuery({ legalEntityScope: undefined }),
            ],
            [
                'the usage query reads the billing owner query',
                withQuery({
                    readModel: {
                        ...model,
                        queries: {
                            owner: {
                                ...model.queries.owner,
                                targetId: index_js_1.CanonicalIdSchema.parse(billing_terms_suite_js_1.quoteId),
                            },
                        },
                    },
                }),
            ],
            [
                'the slot owner is the billing entity',
                withSlot({ ownerEntity: (0, billing_terms_suite_js_1.id)('entity.other') }),
            ],
            ['the slot is tracked', withSlot({ fulfilmentMode: 'scheduled' })],
        ];
        for (const [reason, problem] of refusals)
            strict_1.default.equal(problem, 'BILLING_EVIDENCE_SOURCE_REQUIRED', `${mode}: ${reason}`);
    }
});
(0, node_test_1.default)('a bound record quantity is a required exact number on the billed record', () => {
    const load = (mode) => {
        const loaded = (0, index_js_1.parseNormalizedApplicationPackageJson)((0, billing_terms_suite_js_1.billingFixture)(mode).bytes);
        strict_1.default.ok(loaded.languageVersion === 'v6');
        return loaded;
    };
    const pkg = load('bound');
    const source = pkg.queries.find((q) => q.queryId === billing_terms_suite_js_1.sourceId);
    strict_1.default.ok(source.queryType === 'get');
    const notes = pkg.fields.find((f) => f.fieldId === billing_terms_suite_js_1.notesField);
    const seats = index_js_1.CanonicalIdSchema.parse((0, billing_terms_suite_js_1.id)('field.sales_order_seats'));
    const withSeats = (fieldType, presence = 'required', base = pkg) => {
        const rate = base.billingPlans[0];
        return (0, billing_js_1.billingBindingProblem)({
            ...base,
            fields: [
                ...base.fields,
                { ...notes, fieldId: seats, presence, fieldType },
            ],
            queries: base.queries.map((q) => q.queryId === billing_terms_suite_js_1.sourceId && q.queryType === 'get'
                ? {
                    ...q,
                    selections: [
                        ...q.selections,
                        {
                            ...q.selections[0],
                            field: { ...q.selections[0].field, targetId: seats },
                            selectionId: index_js_1.CanonicalIdSchema.parse((0, billing_terms_suite_js_1.id)('selection.sales_order_seats')),
                        },
                    ],
                }
                : q),
            billingPlans: [
                {
                    ...rate,
                    bindings: {
                        ...rate.bindings,
                        agreedInterval: {
                            ...rate.bindings.agreedInterval,
                            quantityFieldId: seats,
                        },
                    },
                },
            ],
        });
    };
    const integer = {
        kind: 'integerFieldType',
        representation: 'canonicalString',
        schemaVersion: 'v6',
    };
    strict_1.default.equal(withSeats(integer), undefined);
    strict_1.default.equal(withSeats(integer, 'optional'), 'BILLING_SOURCE_FIELDS_REQUIRED', 'an optional quantity cannot bind');
    strict_1.default.equal(withSeats(notes.fieldType), 'BILLING_SOURCE_FIELDS_REQUIRED', 'free text cannot be a quantity');
    // Only the agreed band reads the record quantity. Beside an evidence source
    // (its legs carry the quantity) or a meter (readings) it is refused.
    strict_1.default.equal(withSeats(integer, 'required', load('interval')), undefined, 'an agreed-interval source reads the record quantity');
    for (const [mode, reason] of [
        ['evidence', 'an evidence source rates its legs, not a record quantity'],
        ['arrears', 'a meter source rates readings, not a record quantity'],
    ]) {
        strict_1.default.equal((0, billing_js_1.billingBindingProblem)(load(mode)), undefined, mode);
        strict_1.default.equal(withSeats(integer, 'required', load(mode)), 'BILLING_SOURCE_FIELDS_REQUIRED', reason);
    }
});
(0, node_test_1.default)('the quote and terms permissions are bound by their declared role, not by name', () => {
    const pkg = (0, index_js_1.parseNormalizedApplicationPackageJson)((0, billing_terms_suite_js_1.billingFixture)('bound').bytes);
    strict_1.default.ok(pkg.languageVersion === 'v6');
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(pkg), undefined);
    const refused = 'Billing requires distinct registered operations and exact scoped source, terms and explanation queries under the Billing grants.';
    // Another business names both grants differently.
    const renamed = JSON.parse(JSON.stringify(pkg)
        .replaceAll(`"${billing_terms_suite_js_1.readPermission}"`, `"${(0, billing_terms_suite_js_1.id)('permission.see_charges')}"`)
        .replaceAll(`"${billing_terms_suite_js_1.publishPermission}"`, `"${(0, billing_terms_suite_js_1.id)('permission.set_prices')}"`));
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)(renamed), undefined);
    const withPermission = (permissionId, change) => (0, billing_js_1.billingBindingProblem)({
        ...pkg,
        permissions: pkg.permissions.map((a) => a.permissionId === permissionId ? { ...a, ...change } : a),
    });
    const source = pkg.queries.find((q) => q.queryId === billing_terms_suite_js_1.sourceId);
    for (const [reason, problem] of [
        [
            'the quote grant is a read',
            withPermission(billing_terms_suite_js_1.readPermission, { action: 'update' }),
        ],
        [
            'the quote grant reads the billed record type',
            withPermission(billing_terms_suite_js_1.readPermission, {
                resource: { ...source.sourceEntity, targetId: (0, billing_terms_suite_js_1.id)('entity.other') },
            }),
        ],
        [
            'the terms grant is a write',
            withPermission(billing_terms_suite_js_1.publishPermission, { action: 'read' }),
        ],
        [
            'no other query reads under the quote grant',
            (0, billing_js_1.billingBindingProblem)({
                ...pkg,
                queries: [
                    ...pkg.queries,
                    {
                        ...source,
                        queryId: index_js_1.CanonicalIdSchema.parse((0, billing_terms_suite_js_1.id)('query.other_reader')),
                        permission: {
                            ...source.permission,
                            targetId: index_js_1.CanonicalIdSchema.parse(billing_terms_suite_js_1.readPermission),
                        },
                    },
                ],
            }),
        ],
        [
            'no operation outside the terms writes holds the terms grant',
            (0, billing_js_1.billingBindingProblem)({
                ...pkg,
                operations: pkg.operations.map((o) => o.operationId === (0, billing_terms_suite_js_1.id)('operation.sales_order_release')
                    ? {
                        ...o,
                        permission: {
                            ...o.permission,
                            targetId: index_js_1.CanonicalIdSchema.parse(billing_terms_suite_js_1.publishPermission),
                        },
                    }
                    : o),
            }),
        ],
        [
            'the quote has its own grant, not the source query grant',
            (0, billing_js_1.billingBindingProblem)({
                ...pkg,
                queries: pkg.queries.map((q) => q.queryId === billing_terms_suite_js_1.quoteId ? { ...q, permission: source.permission } : q),
            }),
        ],
    ])
        strict_1.default.equal(problem, refused, reason);
    // Two bound plans on one record type share the grant pair: each plan's
    // quote and terms writes are inside the grants, not "another" reader.
    const rate = pkg.billingPlans[0];
    const bound = rate.bindings;
    const second = (local) => index_js_1.CanonicalIdSchema.parse((0, billing_terms_suite_js_1.id)(local));
    const copied = {
        [bound.publishOperationId]: second('operation.second_publish_terms'),
        [bound.overrideOperationId]: second('operation.second_override_terms'),
        [bound.assignmentOperationId]: second('operation.second_assign_list'),
    };
    const quote = pkg.queries.find((q) => q.queryId === billing_terms_suite_js_1.quoteId);
    strict_1.default.equal((0, billing_js_1.billingBindingProblem)({
        ...pkg,
        queries: [
            ...pkg.queries,
            { ...quote, queryId: second('query.second_billable_quote') },
        ],
        operations: [
            ...pkg.operations,
            ...pkg.operations.flatMap((o) => copied[o.operationId]
                ? [{ ...o, operationId: copied[o.operationId] }]
                : []),
        ],
        billingPlans: [
            rate,
            {
                ...rate,
                id: 'second_plan',
                bindings: {
                    ...bound,
                    quoteQueryId: second('query.second_billable_quote'),
                    publishOperationId: copied[bound.publishOperationId],
                    overrideOperationId: copied[bound.overrideOperationId],
                    assignmentOperationId: copied[bound.assignmentOperationId],
                },
            },
        ],
    }), undefined, 'two bound plans share the quote and terms grants');
});
(0, node_test_1.default)('the serving role has no direct billing table privileges', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('billing-privileges', async ({ pool }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            for (const table of ['billing_rate_tables', 'billing_list_assignments']) {
                const grants = await admin.query("SELECT has_table_privilege('north_star_runtime',$1,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS direct", ['platform.' + table]);
                strict_1.default.equal(grants.rows[0].direct, false, 'direct billing privilege on ' + table);
            }
        }
        finally {
            admin.release();
        }
    });
});
(0, node_test_1.default)('billing publication compares receipt xmin after the transaction ID wraps', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('billing-publication-xid', async ({ pool }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            const functionDefinition = await admin.query("SELECT pg_get_functiondef('platform.billing_publish(text,uuid,text,text)'::regprocedure) AS definition");
            const cast = /r\.xmin=pg_current_xact_id\(\)((?:::[a-z0-9]+)+)/u.exec(functionDefinition.rows[0].definition);
            strict_1.default.ok(cast, 'publication must compare the active transaction ID to receipt xmin');
            // Exercise the installed conversion with an xid8 past the first wrap.
            const converted = await admin.query('SELECT ($1::xid8)' + cast[1] + '::text AS xid', ['4294967338']);
            strict_1.default.deepEqual(converted.rows, [{ xid: '42' }]);
        }
        finally {
            admin.release();
        }
    });
});
(0, node_test_1.default)('the compiler refuses an editable notes source', () => {
    (0, billing_terms_suite_js_1.release)('legacy');
});
(0, node_test_1.default)('the archived serving reader refuses the declaring capacity release', async () => {
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(billing_terms_suite_js_1.precedingDeclarationReader, async (run) => {
        const base = await (0, billing_terms_suite_js_1.archivedBase)(run);
        await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
            strict_1.default.deepEqual(await (0, billing_terms_suite_js_1.probeArchivedBilling)(run, f), {
                outcome: 'exact',
                recordIds: [f.item],
            });
        }, 'demo', 0, 0, base.release);
        await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
            strict_1.default.deepEqual(await (0, billing_terms_suite_js_1.probeArchivedBilling)(run, f), {
                outcome: 'refused',
                code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                message: 'runtime capability northstar.runtime:capability.surface-manifest requires version 30 and this runtime supports 29',
            });
        }, 'demo', 0, 0, await (0, billing_terms_suite_js_1.archivedBillingRelease)('declaration', base));
    });
});
(0, node_test_1.default)('the preceding serving reader answers a stored query and refuses first-allocation billing by name', async () => {
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(billing_terms_suite_js_1.precedingAllocationReader, async (run) => {
        const base = await (0, billing_terms_suite_js_1.archivedBase)(run);
        await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
            strict_1.default.deepEqual(await (0, billing_terms_suite_js_1.probeArchivedBilling)(run, f), {
                outcome: 'exact',
                recordIds: [f.item],
            });
        }, 'demo', 0, 0, base.release);
        await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
            strict_1.default.deepEqual(await (0, billing_terms_suite_js_1.probeArchivedBilling)(run, f), {
                outcome: 'refused',
                code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                message: `runtime capability northstar.runtime:capability.surface-manifest requires version ${billing_js_2.BILLING_ALLOCATION_READER} and this runtime supports 40`,
            });
        }, 'demo', 0, 0, await (0, billing_terms_suite_js_1.archivedBillingRelease)('bound', base));
    });
});
(0, node_test_1.default)('the billing migrations preserve rates and assignments published by the preceding runtime', async () => {
    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(billing_terms_suite_js_1.precedingPublicationWriter, async (run) => {
        const { bytes, permissions } = (0, billing_terms_suite_js_1.billingFixture)('legacy', await (0, billing_terms_suite_js_1.archivedBase)(run));
        strict_1.default.deepEqual(await run(archived_billing_probes_js_1.archivedBillingMigration, {
            definition: Buffer.from(bytes).toString('utf8'),
            permissions: permissions.map((p) => ({
                permissionId: p.permissionId,
                resource: p.resource.targetId,
                action: p.action,
            })),
            migrationDirectory: (0, node_path_1.resolve)('db/migrations'),
        }), { outcome: 'upgraded' });
    });
});
