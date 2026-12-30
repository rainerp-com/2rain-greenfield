"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.languageCoverageApplicationPackages = languageCoverageApplicationPackages;
const layout_js_1 = require("../../packages/canonical-model/src/layout.js");
const design_in_use_js_1 = require("./design-in-use.js");
const calculated_display_draft_js_1 = require("../../packages/customization/src/calculated-display-draft.js");
const definition_js_1 = require("../../packages/domain/src/platform/definition.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const derived_chains_fixture_js_1 = require("./derived-chains-fixture.js");
const universal_calculations_fixture_js_1 = require("./universal-calculations-fixture.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
function languageCoverageApplicationPackages() {
    const application = (0, design_in_use_js_1.composedApplicationDefinition)();
    const description = 'northstar.app:field.item_description';
    const target = {
        entityId: 'northstar.app:entity.item',
        label: 'Item',
        operationIds: [
            'northstar.app:operation.item_create',
            'northstar.app:operation.item_update',
        ],
        fields: [
            {
                fieldId: description,
                label: 'Description',
                valueType: { kind: 'text' },
            },
        ],
    };
    const validationFixture = {
        ...application,
        formulaRules: [
            (0, validation_draft_js_1.literalValidationDraft)(target, {
                fieldId: description,
                check: 'required',
                limit: '',
                message: 'Enter a description.',
            }).rule,
            (0, validation_draft_js_1.literalValidationDraft)(target, {
                fieldId: description,
                check: 'maximumLength',
                limit: '80',
                message: 'Use 80 characters or fewer.',
            }).rule,
        ],
    };
    const name = 'northstar.app:field.location_name';
    const code = 'northstar.app:field.location_code';
    const parent = 'northstar.app:relation.location_parent';
    const location = {
        entityId: 'northstar.app:entity.location',
        label: 'Location',
        operationIds: [
            'northstar.app:operation.location_create',
            'northstar.app:operation.location_update',
        ],
        fields: [
            { fieldId: name, label: 'Name', valueType: { kind: 'text' } },
            { fieldId: code, label: 'Code', valueType: { kind: 'text' } },
        ],
        relatedFields: [
            {
                relationId: parent,
                fieldId: name,
                label: 'Parent location name',
                valueType: { kind: 'text' },
            },
        ],
    };
    const fieldComparisonFixture = {
        ...application,
        formulaRules: [
            (0, validation_draft_js_1.fieldComparisonValidationDraft)(location, {
                fieldId: name,
                operator: 'notEqual',
                otherFieldId: code,
                message: 'The name must differ from the code.',
            }).rule,
            (0, validation_draft_js_1.fieldComparisonValidationDraft)(location, {
                fieldId: name,
                operator: 'notEqual',
                otherFieldId: name,
                relationId: parent,
                message: 'The name must differ from the parent name.',
            }).rule,
        ],
    };
    const source = application;
    const pageLayoutFixture = {
        ...application,
        surfaces: source.surfaces.map((surface) => {
            if (surface.surfaceId !== 'northstar.app:surface.purchase_order_detail')
                return surface;
            const body = (0, layout_js_1.baseLayout)(source, surface, 'detail');
            return {
                ...surface,
                layouts: [
                    {
                        revisionId: 'c5f424f8-a0da-4836-b70e-0bb7a8da26e6',
                        resultLayoutDigest: (0, layout_js_1.layoutDigest)(body),
                        body,
                    },
                ],
            };
        }),
    };
    const valueType = { precision: 38, scale: 18, currency: 'CAD', unit: null };
    const price = 'northstar.app:field.item_price_cad';
    const cost = 'northstar.app:field.item_standard_cost_cad';
    const itemList = 'northstar.app:surface.item_list';
    const margin = (0, calculated_display_draft_js_1.calculatedDisplayDraft)({
        entityId: target.entityId,
        label: target.label,
        recordSurfaceId: 'northstar.app:surface.item_detail',
        fields: [
            { fieldId: price, label: 'Price (CAD)', valueType },
            { fieldId: cost, label: 'Standard cost (CAD)', valueType },
        ],
        lists: [{ surfaceId: itemList, label: 'Items', fields: [price, cost] }],
    }, {
        label: 'Margin CAD',
        operator: 'subtract',
        leftFieldId: price,
        rightFieldId: cost,
        listSurfaceId: itemList,
    }).field;
    const displayFixture = {
        ...application,
        calculatedDisplayFields: [
            margin,
            {
                ...margin,
                fieldId: 'northstar.app:field.custom_item_price_multiple',
                label: 'Twice the CAD price',
                expression: {
                    ...margin.expression,
                    operator: 'multiply',
                    right: {
                        kind: 'decimalLiteral',
                        schemaVersion: 'v6',
                        value: '2',
                        decimalType: { precision: 1, scale: 0, currency: null, unit: null },
                    },
                },
                resultType: { ...valueType, precision: 39 },
            },
        ],
    };
    const workflowFixture = {
        ...application,
        workflows: [
            {
                schemaVersion: 'v6',
                workflowId: 'sample-receipt-workflow',
                trigger: 'goodsReceiptPosted',
                bodyDigest: 'a'.repeat(64),
                grants: { operations: [], queries: [] },
            },
        ],
    };
    return [
        pageLayoutFixture,
        application,
        workflowFixture,
        displayFixture,
        (0, definition_js_1.platformModuleDefinition)(),
        validationFixture,
        fieldComparisonFixture,
        // ADR-0074 for ADR-0094: a positive v6 fixture declaring a derived stored
        // decimal, an on-read rollup, a create-only field and a stored-currency
        // money compared with zero.
        (0, line_totals_fixture_js_1.rentalContractAuthored)(),
        // X12: chained derived values and a derived total.
        (0, derived_chains_fixture_js_1.chainAuthored)(),
        // COVERAGE-RECURSION-1: the UNIVERSAL-CALCULATIONS-1 fixture its unit and
        // PostgreSQL tests bind and store, so a calculation term is observed at a
        // position exactly when a test in the tree runs it there.
        (0, universal_calculations_fixture_js_1.calculationsAuthored)(),
    ];
}
