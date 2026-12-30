"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LINE-TOTALS slice 1 (ADR-0094): the evaluator (the one rounding site), the
 * binder's compile refusals and the compiled contracts and floors. Each
 * refusal names the one check whose removal reds it (rule 8;
 * test/evidence/LINE-TOTALS-s1.expected-red.json lists them).
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const quantity_storage_js_1 = require("../../packages/compiler/src/quantity-storage.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const measured_entry_fixture_js_1 = require("../helpers/measured-entry-fixture.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const document_editor_js_1 = require("../../apps/web/src/document-editor.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const f = (fieldId) => ({ kind: 'field', fieldId });
const lit = (value) => ({ kind: 'decimalLiteral', value });
const op = (operator, left, right) => ({ kind: 'arithmetic', operator, left, right });
const field = (expression, extra = {}) => ({
    classification: 'INTERNAL',
    fieldId: line_totals_fixture_js_1.AMOUNT,
    precision: 18,
    scale: 2,
    rounding: 'halfAwayFromZero',
    expression,
    ...extra,
});
const amountExpression = line_totals_fixture_js_1.amountDerivation.expression;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const rateNonNegative = line_totals_fixture_js_1.rateNonNegative;
(0, node_test_1.default)('LINE-TOTALS-s1 evaluator: 1.5 x 0.33 = 0.495 stores 0.50, rounded half away from zero', () => {
    const outcome = (0, line_totals_js_1.evaluateDerivedField)(field(op('multiply', f('a'), f('b'))), {
        a: '1.5',
        b: '0.33',
    });
    strict_1.default.deepEqual(outcome, { kind: 'value', value: '0.5', coefficient: 50n }, 'a half-way amount was not rounded away from zero');
});
(0, node_test_1.default)('LINE-TOTALS-s1 evaluator: -0.125 stores -0.13, away from zero on the negative side', () => {
    const outcome = (0, line_totals_js_1.evaluateDerivedField)(field(op('multiply', f('a'), lit('1'))), { a: '-0.125' });
    strict_1.default.deepEqual(outcome, { kind: 'value', value: '-0.13', coefficient: -13n }, 'a negative half-way amount was not rounded away from zero');
});
(0, node_test_1.default)('LINE-TOTALS-s1 evaluator: 1 x 10.00 x (1 - 12.5 x 0.01) = 8.75', () => {
    const outcome = (0, line_totals_js_1.evaluateDerivedField)(field(amountExpression), {
        [(0, line_totals_fixture_js_1.l)('days')]: '1',
        [(0, line_totals_fixture_js_1.l)('daily_rate')]: '10.00',
        [(0, line_totals_fixture_js_1.l)('discount')]: '12.5',
    });
    strict_1.default.equal(outcome.kind === 'value' && outcome.value, '8.75', 'the discount term was not subtracted exactly');
});
(0, node_test_1.default)('LINE-TOTALS-s1 evaluator: a blank discount is priced by absentAs, and an absent operand makes the amount absent', () => {
    const values = { [(0, line_totals_fixture_js_1.l)('days')]: '2', [(0, line_totals_fixture_js_1.l)('daily_rate')]: '10' };
    const priced = (0, line_totals_js_1.evaluateDerivedField)(field(amountExpression, { absentAs: { [(0, line_totals_fixture_js_1.l)('discount')]: '0' } }), values);
    strict_1.default.equal(priced.kind === 'value' && priced.value, '20', 'a blank discount was not priced by its absence default');
    strict_1.default.deepEqual((0, line_totals_js_1.evaluateDerivedField)(field(amountExpression), values), {
        kind: 'absent',
    });
    strict_1.default.deepEqual((0, line_totals_js_1.evaluateDerivedField)(field(amountExpression, { absentAs: { [(0, line_totals_fixture_js_1.l)('discount')]: '0' } }), { [(0, line_totals_fixture_js_1.l)('days')]: '2' }), { kind: 'absent' });
});
(0, node_test_1.default)('LINE-TOTALS-s1 evaluator: an amount whose integer part does not fit the target precision overflows by name', () => {
    strict_1.default.deepEqual((0, line_totals_js_1.evaluateDerivedField)(field(op('multiply', f('a'), f('b'))), {
        a: '999999999',
        b: '999999999',
    }), { kind: 'overflow' }, 'an overflowing amount was not refused');
    strict_1.default.equal((0, line_totals_js_1.evaluateDerivedField)(field(op('multiply', f('a'), f('b'))), {
        a: '99999999',
        b: '99999999',
    }).kind, 'value');
});
// ---------------------------------------------------------------------------
// The binder and the compiler
// ---------------------------------------------------------------------------
function bind(authored) {
    return (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
}
/** The binder refuses with exactly `message`; `reason` is the declared red. */
function refuses(authored, message, reason) {
    const bound = bind(authored);
    strict_1.default.equal(bound.status, 'refused', reason);
    const actual = bound.status === 'refused' ? bound.message : '';
    if (typeof message === 'string')
        strict_1.default.equal(actual, message, reason);
    else
        strict_1.default.match(actual, message, reason);
}
const withDerivation = (authored, expression) => {
    const declaration = { ...line_totals_fixture_js_1.amountDerivation, expression };
    delete declaration.absentAs;
    authored.derivedDecimals = [declaration];
    return authored;
};
(0, node_test_1.default)('LINE-TOTALS-s1 binder: the rental fixture binds a derived amount, an on-read total and a create-only currency', () => {
    const bound = bind((0, line_totals_fixture_js_1.rentalContractAuthored)());
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    strict_1.default.deepEqual(bound.binding.derived.get(line_totals_fixture_js_1.LINES)?.map(({ fieldId }) => fieldId), [line_totals_fixture_js_1.AMOUNT]);
    strict_1.default.deepEqual(bound.binding.rollups.get(line_totals_fixture_js_1.CONTRACT), [
        {
            fieldId: line_totals_fixture_js_1.TOTAL,
            lineEntityId: line_totals_fixture_js_1.LINES,
            relationId: `${line_totals_fixture_js_1.NS}:relation.custom_rental_contract_lines_parent`,
            aggregandFieldId: line_totals_fixture_js_1.AMOUNT,
            precision: 22,
            scale: 2,
            lineQueryId: `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_lines_list`,
        },
    ]);
    strict_1.default.deepEqual(bound.binding.createOnly.get(line_totals_fixture_js_1.CONTRACT), [(0, line_totals_fixture_js_1.h)('currency')]);
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: money times money refuses', () => {
    refuses(withDerivation((0, line_totals_fixture_js_1.rentalContractAuthored)(), op('multiply', f((0, line_totals_fixture_js_1.l)('daily_rate')), f((0, line_totals_fixture_js_1.l)('daily_rate')))), 'Money cannot be multiplied by money.', 'money times money was admitted');
});
const quantities = [
    { label: 'Hours', type: 'quantity', scale: 2, unit: 'h' },
    { label: 'Crew hours', type: 'quantity', scale: 2, unit: 'h' },
    {
        label: 'List price',
        type: 'money',
        currency: { kind: 'fixed', code: 'USD' },
    },
];
const variant = () => {
    const authored = (0, line_totals_fixture_js_1.variantAuthored)(quantities);
    const injected = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    for (const key of ['createOnlyFields', 'rollups', 'formulaRules'])
        authored[key] = injected[key];
    return authored;
};
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a quantity with a unit times a quantity with a unit refuses', () => {
    refuses(withDerivation(variant(), op('multiply', f((0, line_totals_fixture_js_1.l)('hours')), f((0, line_totals_fixture_js_1.l)('crew_hours')))), 'A quantity cannot be multiplied by a quantity.', 'a quantity times a quantity was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a quantity with a unit times a header-currency rate is admitted (currency x unit)', () => {
    const bound = bind(withDerivation(variant(), op('multiply', f((0, line_totals_fixture_js_1.l)('hours')), f((0, line_totals_fixture_js_1.l)('daily_rate')))));
    strict_1.default.equal(bound.status, 'bound', JSON.stringify(bound));
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a fixed-USD price under a header-currency amount refuses', () => {
    refuses(withDerivation(variant(), op('multiply', f((0, line_totals_fixture_js_1.l)('days')), f((0, line_totals_fixture_js_1.l)('list_price')))), 'The derivation and its target read their currency through the same field.', 'a fixed-currency price was admitted under a header-currency amount');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: an operand that is a total refuses (X12 admits another derived value of the row)', () => {
    refuses(withDerivation((0, line_totals_fixture_js_1.rentalContractAuthored)(), op('multiply', f(line_totals_fixture_js_1.TOTAL), f((0, line_totals_fixture_js_1.l)('daily_rate')))), 'A stored derived value cannot read a total; compute it as a derived total of the record instead.', 'a total operand was admitted');
});
const FROZEN = 'The currency field this value reads must be declared create-only and required.';
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a header currency that is not create-only refuses', () => {
    refuses((0, line_totals_fixture_js_1.rentalContractAuthored)({ createOnly: false }), FROZEN, 'a currency that is not create-only was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a header currency that is not required refuses', () => {
    const optional = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    optional.fields.find((entry) => entry.fieldId === (0, line_totals_fixture_js_1.h)('currency')).presence = 'optional';
    refuses(optional, FROZEN, 'an optional currency was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a total over amounts in a currency other than its header refuses', () => {
    const lineCurrency = (0, line_totals_fixture_js_1.variantAuthored)([
        { label: 'Line currency', type: 'currency', required: true },
        {
            label: 'Charge',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Line currency' },
        },
    ]);
    const injected = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    for (const key of ['createOnlyFields', 'derivedDecimals', 'formulaRules'])
        lineCurrency[key] = injected[key];
    lineCurrency.fields.find((entry) => entry.fieldId === (0, line_totals_fixture_js_1.l)('charge')).presence = 'required';
    lineCurrency.rollups = [
        { ...(0, line_totals_fixture_js_1.totalRollup)(1_000), aggregandFieldId: (0, line_totals_fixture_js_1.l)('charge') },
    ];
    refuses(lineCurrency, "A total's amounts read their currency from a field of the totalled record, through the totalled relation.", 'a total over amounts in another currency was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a required derived target refuses', () => {
    const required = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    required.fields.find((entry) => entry.fieldId === line_totals_fixture_js_1.AMOUNT).presence = 'required';
    refuses(required, 'A derived value is optional: it is absent while an operand is absent.', 'a required derived target was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a derivation nested deeper than four levels refuses', () => {
    const deep = op('multiply', op('multiply', op('multiply', op('multiply', f((0, line_totals_fixture_js_1.l)('days')), lit('1')), lit('1')), lit('1')), f((0, line_totals_fixture_js_1.l)('daily_rate')));
    refuses(withDerivation((0, line_totals_fixture_js_1.rentalContractAuthored)(), deep), 'Nest a derivation at most four levels deep.', 'a derivation deeper than four levels was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a validation watching a derived value refuses', () => {
    const watched = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    watched.formulaRules = [
        ...watched.formulaRules,
        {
            ...rateNonNegative,
            ruleId: `${line_totals_fixture_js_1.NS}:validation.custom_rental_contract_lines_amount_nonnegative`,
            fieldAnchors: [line_totals_fixture_js_1.AMOUNT],
            predicate: {
                ...rateNonNegative.predicate,
                left: { ...rateNonNegative.predicate.left, fieldId: line_totals_fixture_js_1.AMOUNT },
            },
        },
    ];
    refuses(watched, 'Validate the operands of a derived value, not the derived value.', 'a validation watching a derived value was admitted');
});
(0, node_test_1.default)("LINE-TOTALS-s1 binder: a stored total refuses with slice 1's not-yet diagnostic", () => {
    const stored = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    stored.rollups = [{ ...(0, line_totals_fixture_js_1.totalRollup)(1_000), materialize: 'stored' }];
    refuses(stored, /^A stored total is not available yet/u, 'a stored total was admitted in slice 1');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a total whose record and lines differ in company ownership refuses', () => {
    const mixed = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    mixed.entities.find((entry) => entry.entityId === line_totals_fixture_js_1.LINES).companyOwnership = 'tenantShared';
    refuses(mixed, 'A record and the lines it totals have the same company ownership.', 'a total over lines of another company ownership was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a total wider than 38 digits refuses', () => {
    const wide = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    wide.fields.find((entry) => entry.fieldId === line_totals_fixture_js_1.AMOUNT).fieldType.precision = 36;
    refuses(wide, 'A total holds at most 38 digits: lower the line maximum or the amount precision.', 'a total wider than 38 digits was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: create-only is refused on a numbered field, a derived value and a total', () => {
    const declare = (fieldId, entityId, message, reason) => {
        const authored = (0, line_totals_fixture_js_1.rentalContractAuthored)();
        authored.createOnlyFields = [
            ...authored.createOnlyFields,
            { schemaVersion: 'v6', fieldId, entityId },
        ];
        refuses(authored, message, reason);
    };
    declare(`${line_totals_fixture_js_1.NS}:field.sales_order_number`, `${line_totals_fixture_js_1.NS}:entity.sales_order`, 'A document number is assigned by the server, so it is not a create-only input.', 'create-only was admitted on a numbered field');
    declare(line_totals_fixture_js_1.AMOUNT, line_totals_fixture_js_1.LINES, 'A derived value is written by the server, so it is not a create-only input.', 'create-only was admitted on a derived value');
    declare(line_totals_fixture_js_1.TOTAL, line_totals_fixture_js_1.CONTRACT, 'A total is not a create-only field.', 'create-only was admitted on a total');
});
function compiled(authored) {
    const result = (0, line_totals_fixture_js_1.compileRental)(authored);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.status === 'compiled' ? null : result.diagnostics));
    return result;
}
function family(release, familyId) {
    const reference = release.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
    return reference;
}
function payload(release, familyId) {
    const reference = family(release, familyId);
    const decode = (hash) => JSON.parse(new TextDecoder().decode(release.bundle.artifacts.find((a) => a.contentHash === hash)
        .canonicalBytes));
    const manifest = decode(reference.artifactRoot);
    const chunks = manifest.chunks ?? [];
    if (!chunks.length)
        return manifest;
    const parts = chunks.map(({ contentHash }) => decode(contentHash));
    return {
        operations: parts.flatMap((part) => part.operations ?? []),
        queries: parts.flatMap((part) => part.queries ?? []),
    };
}
const contractOf = (release, local) => payload(release, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog).operations.find(({ operationId }) => operationId === `${line_totals_fixture_js_1.NS}:operation.custom_rental_contract_${local}`).inputContract;
(0, node_test_1.default)('LINE-TOTALS-s1 compiler: the line contracts strip and name the derived amount, the header update names its create-only currency, and the get carries the total', () => {
    const release = compiled((0, application_before_stock_count_workflow_js_1.withoutBooks)((0, line_totals_fixture_js_1.rentalContractAuthored)()));
    for (const local of ['lines_create', 'lines_update']) {
        const contract = contractOf(release, local);
        strict_1.default.ok(!contract.writableFieldIds.includes(line_totals_fixture_js_1.AMOUNT), `the ${local} contract offers the derived amount`);
        strict_1.default.deepEqual(contract.derivedFields.map((d) => d.fieldId), [line_totals_fixture_js_1.AMOUNT]);
    }
    const update = contractOf(release, 'update');
    strict_1.default.ok(!update.writableFieldIds.includes((0, line_totals_fixture_js_1.h)('currency')), 'the header update offers the create-only currency');
    strict_1.default.deepEqual(update.createOnlyFieldIds, [(0, line_totals_fixture_js_1.h)('currency')]);
    strict_1.default.ok(contractOf(release, 'create').writableFieldIds.includes((0, line_totals_fixture_js_1.h)('currency')));
    for (const local of [
        'lines_create',
        'lines_update',
        'lines_archive',
        'lines_restore',
    ])
        strict_1.default.deepEqual(contractOf(release, local).totalledRelations, [
            {
                maximumLines: 1_000,
                relationId: `${line_totals_fixture_js_1.NS}:relation.custom_rental_contract_lines_parent`,
            },
        ]);
    const get = payload(release, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog).queries.find(({ queryId }) => queryId === `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_get`);
    strict_1.default.equal(get.rollups[0].fieldId, line_totals_fixture_js_1.TOTAL);
    strict_1.default.equal(family(release, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)
        .requiredRuntimeCapability.minimumVersion, line_totals_js_1.LINE_TOTALS_OPERATION_READER);
    strict_1.default.equal(family(release, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog)
        .requiredRuntimeCapability.minimumVersion, line_totals_js_1.ROLLUP_QUERY_READER);
});
(0, node_test_1.default)('LINE-TOTALS-s1 compiler: a release without the keys emits none of them, and one rollup changes the operation and query chunks', () => {
    const plain = compiled((0, line_totals_fixture_js_1.patchedAuthored)());
    const operations = payload(plain, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog);
    for (const operation of operations.operations)
        for (const key of [
            'derivedFields',
            'createOnlyFieldIds',
            'totalledRelations',
        ])
            strict_1.default.ok(!(key in (operation.inputContract ?? {})), key);
    strict_1.default.ok(payload(plain, protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog).queries.every((query) => !('rollups' in query)));
    strict_1.default.ok(family(plain, protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)
        .requiredRuntimeCapability.minimumVersion < line_totals_js_1.LINE_TOTALS_OPERATION_READER);
    // With one rollup added (and the derivation and currency it needs), the
    // byte-identity checks can see the change.
    const declaring = compiled((0, line_totals_fixture_js_1.rentalContractAuthored)({ validations: false }));
    for (const familyId of [
        protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog,
        protocol_js_1.PROJECTION_FAMILY_IDS.queryCatalog,
    ])
        strict_1.default.notEqual(family(declaring, familyId).artifactRoot, family(plain, familyId).artifactRoot, `${familyId} did not change`);
});
(0, node_test_1.default)('LINE-TOTALS-s1 compiler: money compared with zero alone raises the operation floor; a non-zero bound still refuses', () => {
    const zeroOnly = (0, line_totals_fixture_js_1.patchedAuthored)();
    zeroOnly.formulaRules = [...(zeroOnly.formulaRules ?? []), rateNonNegative];
    strict_1.default.equal(family(compiled(zeroOnly), protocol_js_1.PROJECTION_FAMILY_IDS.operationCatalog)
        .requiredRuntimeCapability.minimumVersion, line_totals_js_1.LINE_TOTALS_OPERATION_READER);
    const nonZero = (0, line_totals_fixture_js_1.patchedAuthored)();
    nonZero.formulaRules = [
        ...(nonZero.formulaRules ?? []),
        {
            ...rateNonNegative,
            predicate: {
                ...rateNonNegative.predicate,
                right: {
                    ...rateNonNegative.predicate.right,
                    scalar: { ...rateNonNegative.predicate.right.scalar, value: '1' },
                },
            },
        },
    ];
    strict_1.default.throws(() => (0, line_totals_fixture_js_1.compileRental)(nonZero), /CANON_VALIDATION_BINDING_UNSUPPORTED/u, 'a non-zero bound on stored-currency money was admitted');
});
// ---------------------------------------------------------------------------
// The document editor's save (ADR-0094 Contract 3)
// ---------------------------------------------------------------------------
/** The operation binding the editor reads, from a compiled input contract. */
function editorOperation(contract) {
    const fields = contract.fields;
    const writable = contract.writableFieldIds;
    return {
        inputFields: fields.filter((field) => field.writable && writable.includes(field.fieldId)),
        ...(contract.derivedFields
            ? { derivedFields: contract.derivedFields }
            : {}),
        ...(contract.createOnlyFieldIds
            ? { createOnlyFieldIds: contract.createOnlyFieldIds }
            : {}),
    };
}
const ids = (fields) => fields.map(({ fieldId }) => fieldId);
(0, node_test_1.default)('LINE-TOTALS-s1 editor: a saved document saves with its create-only currency frozen and never sent', () => {
    const release = compiled((0, line_totals_fixture_js_1.rentalContractAuthored)());
    const header = [{ fieldId: (0, line_totals_fixture_js_1.h)('name') }, { fieldId: (0, line_totals_fixture_js_1.h)('currency') }];
    const update = editorOperation(contractOf(release, 'update'));
    strict_1.default.deepEqual(ids((0, document_editor_js_1.editorFieldsToSave)(header, update, true)), [(0, line_totals_fixture_js_1.h)('name')], 'a saved document with a create-only currency could not be saved');
    // On create the currency is offered and sent.
    strict_1.default.deepEqual(ids((0, document_editor_js_1.editorFieldsToSave)(header, editorOperation(contractOf(release, 'create')), false)), [(0, line_totals_fixture_js_1.h)('name'), (0, line_totals_fixture_js_1.h)('currency')]);
});
(0, node_test_1.default)('LINE-TOTALS-s1 editor: a derived line amount is shown, never sent', () => {
    const release = compiled((0, line_totals_fixture_js_1.rentalContractAuthored)());
    const lineFields = [
        'line_number',
        'item',
        'days',
        'daily_rate',
        'discount',
        'amount',
    ].map((local) => ({ fieldId: (0, line_totals_fixture_js_1.l)(local) }));
    for (const [local, saved] of [
        ['lines_create', false],
        ['lines_update', true],
    ])
        strict_1.default.ok(!ids((0, document_editor_js_1.editorFieldsToSave)(lineFields, editorOperation(contractOf(release, local)), saved)).includes(line_totals_fixture_js_1.AMOUNT), `the editor sent the derived amount on ${local}`);
});
(0, node_test_1.default)('LINE-TOTALS-s1 editor: a field missing from the update contract WITHOUT the marker still throws (fail-closed)', () => {
    const release = compiled((0, line_totals_fixture_js_1.rentalContractAuthored)());
    const header = [{ fieldId: (0, line_totals_fixture_js_1.h)('name') }, { fieldId: (0, line_totals_fixture_js_1.h)('currency') }];
    const unmarked = editorOperation(contractOf(release, 'update'));
    delete unmarked.createOnlyFieldIds;
    strict_1.default.throws(() => (0, document_editor_js_1.editorFieldsToSave)(header, unmarked, true), /Editor field unavailable/u, 'an unmarked missing field was silently skipped');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a totalled relation that a record template fills refuses a maximum below the template bound', () => {
    // A record template creates up to 100 members plus 100 entered lines; its
    // content is tenant data, so the compiler refuses on that bound.
    const normalized = structuredClone((0, index_js_1.normalizeApplicationPackage)((0, line_totals_fixture_js_1.rentalContractAuthored)({ maximumLines: 199 })));
    normalized.surfaces = [
        ...normalized.surfaces,
        {
            surfaceId: `${line_totals_fixture_js_1.NS}:surface.custom_rental_contract_template_probe`,
            lifecycle: 'active',
            recordTemplateBinding: { body: { parentRelationId: line_totals_fixture_js_1.PARENT } },
        },
    ];
    const bound = (0, line_totals_js_1.bindLineTotals)(normalized);
    strict_1.default.equal(bound.status === 'refused' && bound.message, 'A record template can create up to 200 lines, more than this line maximum.', 'a template larger than the line maximum was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a derivation whose unit differs from its target refuses', () => {
    const units = (0, line_totals_fixture_js_1.variantAuthored)([
        { label: 'Hours', type: 'quantity', scale: 2, unit: 'h' },
        { label: 'Billed hours', type: 'quantity', scale: 2, unit: 'h' },
    ]);
    const injected = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    for (const key of ['createOnlyFields', 'formulaRules'])
        units[key] = injected[key];
    units.derivedDecimals = [
        {
            schemaVersion: 'v6',
            fieldId: (0, line_totals_fixture_js_1.l)('billed_hours'),
            entityId: line_totals_fixture_js_1.LINES,
            expression: op('multiply', f((0, line_totals_fixture_js_1.l)('days')), lit('8')),
            rounding: 'halfAwayFromZero',
        },
    ];
    refuses(units, 'The derivation and its target have the same unit.', 'a unitless derivation was admitted into a quantity with a unit');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: an absence default must name an operand of its derivation', () => {
    const stray = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    stray.derivedDecimals = [
        {
            ...line_totals_fixture_js_1.amountDerivation,
            absentAs: [{ fieldId: (0, line_totals_fixture_js_1.l)('item'), value: '0' }],
        },
    ];
    refuses(stray, 'An absence default names one operand of this derivation once.', 'an absence default on a non-operand was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a total sums a derived value or a required decimal, never an optional one', () => {
    const optional = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    optional.rollups = [
        { ...(0, line_totals_fixture_js_1.totalRollup)(1_000), aggregandFieldId: (0, line_totals_fixture_js_1.l)('daily_rate') },
    ];
    refuses(optional, 'A total sums a derived value or a required stored decimal of its lines.', 'a total over an optional stored amount was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: totals over one relation declare one maximum', () => {
    const two = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    two.rollups = [
        (0, line_totals_fixture_js_1.totalRollup)(1_000),
        { ...(0, line_totals_fixture_js_1.totalRollup)(500), fieldId: (0, line_totals_fixture_js_1.h)('total_again'), label: 'Total again' },
    ];
    refuses(two, 'Every total over one relation declares the same line maximum.', 'two maxima on one relation were admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a total is authorized only by an unfiltered lines list query', () => {
    const listId = `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_lines_list`;
    const filterLines = (queries) => {
        const list = queries.find((query) => query.queryId === listId);
        list.filter = {
            ...list.filter,
            value: false,
        };
        return list;
    };
    const filtered = structuredClone((0, index_js_1.normalizeApplicationPackage)((0, line_totals_fixture_js_1.rentalContractAuthored)()));
    filterLines(filtered.queries);
    const refused = (0, line_totals_js_1.bindLineTotals)(filtered);
    strict_1.default.equal(refused.status === 'refused' && refused.message, 'A total is read under an unfiltered list query of its lines, so it never sums a line that query hides.', 'a total under a filtered lines query was admitted');
    // A filtered list ahead of an unfiltered one: the total binds the
    // unfiltered one, never the first.
    const both = structuredClone((0, index_js_1.normalizeApplicationPackage)((0, line_totals_fixture_js_1.rentalContractAuthored)()));
    const unfiltered = structuredClone(both.queries.find((query) => query.queryId === listId));
    unfiltered.queryId = `${listId}_all`;
    filterLines(both.queries);
    both.queries.push(unfiltered);
    const bound = (0, line_totals_js_1.bindLineTotals)(both);
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    strict_1.default.equal(bound.binding.rollups.get(line_totals_fixture_js_1.CONTRACT)?.[0]?.lineQueryId, `${listId}_all`, 'a total under a filtered lines query was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: a total needs the lines list query and a direct get to read it', () => {
    const noList = structuredClone((0, index_js_1.normalizeApplicationPackage)((0, line_totals_fixture_js_1.rentalContractAuthored)()));
    noList.queries = noList.queries.filter((query) => query.queryId !== `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_lines_list`);
    const listless = (0, line_totals_js_1.bindLineTotals)(noList);
    strict_1.default.equal(listless.status === 'refused' && listless.message, "A total is read under its lines' list query, which selects the summed field.", 'a total with no lines list query was admitted');
    const noGet = structuredClone((0, index_js_1.normalizeApplicationPackage)((0, line_totals_fixture_js_1.rentalContractAuthored)()));
    noGet.queries = noGet.queries.filter((query) => query.queryId !== `${line_totals_fixture_js_1.NS}:query.custom_rental_contract_get`);
    const getless = (0, line_totals_js_1.bindLineTotals)(noGet);
    strict_1.default.equal(getless.status === 'refused' && getless.message, 'A total is read by an active direct get of its record type.', 'a total with no direct get was admitted');
});
(0, node_test_1.default)('LINE-TOTALS-s1 binder: duplicate declarations and a total reusing a field ID refuse', () => {
    const twice = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    twice.derivedDecimals = [line_totals_fixture_js_1.amountDerivation, line_totals_fixture_js_1.amountDerivation];
    refuses(twice, 'Derive a field once.', 'a field derived twice was admitted');
    const doubled = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    doubled.createOnlyFields = [
        ...doubled.createOnlyFields,
        ...doubled.createOnlyFields,
    ];
    refuses(doubled, 'Declare a field create-only once.', 'a field declared create-only twice was admitted');
    const reused = (0, line_totals_fixture_js_1.rentalContractAuthored)();
    reused.rollups = [{ ...(0, line_totals_fixture_js_1.totalRollup)(1_000), fieldId: (0, line_totals_fixture_js_1.h)('name') }];
    refuses(reused, 'A total has its own field ID, used by nothing else.', "a total reusing a stored field's ID was admitted");
});
(0, node_test_1.default)('Two independently named record groups compile executed coupled witnesses', () => {
    const { authored, bindings } = (0, measured_entry_fixture_js_1.measuredFixture)();
    const definition = index_js_1.VersionedAuthoredApplicationPackageSchema.parse({
        ...authored,
        package: { ...authored.package, provenance: 'firstParty' },
    });
    strict_1.default.equal(definition.languageVersion, 'v6');
    const normalized = (0, index_js_1.normalizeApplicationPackage)(definition);
    strict_1.default.equal((0, index_js_1.invalidQuantityEntry)(normalized), undefined);
    const priced = structuredClone(normalized);
    const fixed = structuredClone(measured_entry_fixture_js_1.cut);
    delete fixed.owner;
    delete fixed.conversion.ownerRelationId;
    fixed.fixed = {
        unitId: priced.capabilityRequirements[0].capabilityId,
        code: 'L',
    };
    Object.assign(priced, { quantityEntries: [fixed] });
    strict_1.default.equal((0, index_js_1.invalidQuantityEntry)(priced), undefined);
    const tieredPrice = structuredClone(priced);
    const rule = authored.resolvedValues?.[0];
    strict_1.default.ok(rule);
    Object.assign(tieredPrice, {
        resolvedValues: [
            {
                ...rule,
                tiers: {
                    ...rule.tiers,
                    rows: { ...rule.tiers.rows, quantityFieldId: fixed.fieldId },
                },
            },
        ],
    });
    strict_1.default.equal((0, index_js_1.invalidQuantityEntry)(tieredPrice), fixed.fieldId);
    const price = priced.fields.find((f) => f.entity.targetId === measured_entry_fixture_js_1.cut.entityId && f.fieldId.endsWith('_name'));
    Object.assign(price, {
        fieldType: {
            schemaVersion: 'v6',
            kind: 'moneyFieldType',
            precision: 38,
            scale: 2,
            currencyCode: 'CAD',
        },
    });
    Object.assign(priced, {
        derivedDecimals: [
            {
                fieldId: price.fieldId,
                expression: { kind: 'field', fieldId: measured_entry_fixture_js_1.cut.fieldId },
            },
        ],
    });
    strict_1.default.equal((0, index_js_1.invalidQuantityEntry)(priced), measured_entry_fixture_js_1.cut.fieldId, 'a fixed-unit entry fed an amount with no saved price basis');
    const history = (0, measured_entry_fixture_js_1.measuredFixture)(true);
    const before = (0, line_totals_fixture_js_1.compileRental)(history.authored, history.bindings);
    strict_1.default.ok(before.status === 'compiled', JSON.stringify(before.diagnostics));
    strict_1.default.equal((0, release_verification_service_js_1.releaseVerificationBinding)(before).plan.scenarios.some((s) => s.kind === 'coupledRecord'), false);
    const result = (0, line_totals_fixture_js_1.compileRental)(authored, bindings, before);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.diagnostics));
    const payloads = result.bundle.artifacts
        .filter((a) => a.artifactKind === 'projectionChunk')
        .map((a) => JSON.parse(new TextDecoder().decode(a.canonicalBytes)));
    const plan = payloads.find((p) => p.kind === 'verificationPlanPayload');
    const subjects = plan.scenarios
        .filter((s) => s.kind === 'coupledRecord')
        .map((s) => s.subjectId)
        .sort();
    strict_1.default.deepEqual(subjects, [measured_entry_fixture_js_1.cut.fieldId, measured_entry_fixture_js_1.visit.fieldId].sort(), 'a bound record type lost its executable witness');
    const operations = payloads.find((p) => p.kind === 'operationCatalogPayload');
    const queries = payloads.find((p) => p.kind === 'queryCatalogPayload');
    const storage = payloads.find((p) => p.kind === 'storageTargetPayload');
    strict_1.default.equal((0, index_js_1.quantityCatalogProblem)(normalized, operations, queries), false);
    strict_1.default.equal((0, quantity_storage_js_1.quantityStorageProblem)(normalized, storage), false);
    strict_1.default.doesNotThrow(() => (0, release_verification_service_js_1.releaseVerificationBinding)(result));
    const forged = structuredClone(queries);
    forged.queries.find((q) => q.queryId === measured_entry_fixture_js_1.cut.conversion.queryId).permissionId = forged.queries.find((q) => q.queryId === measured_entry_fixture_js_1.cut.unit.queryId).permissionId;
    strict_1.default.equal((0, index_js_1.quantityCatalogProblem)(normalized, operations, forged), true, 'a substituted catalogue grant was admitted');
    const shared = structuredClone(storage);
    delete shared.entities.find((e) => e.entityId === measured_entry_fixture_js_1.cut.conversion.entityId).legalEntity;
    strict_1.default.equal((0, quantity_storage_js_1.quantityStorageProblem)(normalized, shared), true, 'company-owned rules lost their storage scope');
    const missing = structuredClone(result);
    const artifact = missing.bundle.artifacts.find((a) => a.artifactKind === 'projectionChunk' &&
        JSON.parse(new TextDecoder().decode(a.canonicalBytes)).kind ===
            'verificationPlanPayload');
    const stripped = {
        ...plan,
        scenarios: plan.scenarios.filter((s) => s.subjectId !== measured_entry_fixture_js_1.cut.fieldId),
    };
    Object.assign(artifact, {
        canonicalBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(stripped)),
    });
    strict_1.default.throws(() => (0, release_verification_service_js_1.releaseVerificationBinding)(missing), { code: 'VERIFICATION_FIXTURE_MISSING' }, 'a missing witness was admitted');
    Reflect.deleteProperty(missing, 'normalizedDefinitionBytes');
    strict_1.default.throws(() => (0, release_verification_service_js_1.releaseVerificationBinding)(missing), { code: 'VERIFICATION_FIXTURE_MISSING' }, 'a coupled operation lost both its witness and source');
});
(0, node_test_1.default)('A measured template line may take its declared base from its document', () => {
    const { authored, bindings } = (0, measured_entry_fixture_js_1.measuredTemplateFixture)();
    const result = (0, line_totals_fixture_js_1.compileRental)(authored, bindings);
    strict_1.default.ok(result.status === 'compiled', JSON.stringify(result.diagnostics));
    strict_1.default.ok((0, release_verification_service_js_1.releaseVerificationBinding)(result).plan.scenarios.some((s) => s.kind === 'coupledRecord'));
});
