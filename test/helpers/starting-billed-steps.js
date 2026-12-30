"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CEILING = exports.START = exports.SETUP = exports.RATE = exports.LINES = exports.N = void 0;
/** LOOKUP-KEEP-1: billed lines whose rate starts at the one of their client. */
const billable_fixture_js_1 = require("./billable-fixture.js");
const billed_charge_fixture_js_1 = require("./billed-charge-fixture.js");
exports.N = 'northstar.app:';
exports.LINES = 'custom_job_lines';
exports.RATE = `${exports.N}field.${exports.LINES}_agreed_rate`;
const step = (name, patch) => ({ name, draft: () => patch });
const rate = { label: 'Agreed rate', type: 'decimal', scale: 2 };
exports.SETUP = [
    ...(0, billed_charge_fixture_js_1.chargeChanges)().map((patch, at) => step(`Billing ${String(at)}`, patch)),
    step('Rates and notes', {
        kind: 'changeSet',
        patches: [
            { kind: 'addField', entity: billable_fixture_js_1.BILLABLE.client, field: rate },
            {
                kind: 'addLink',
                entity: billed_charge_fixture_js_1.CHARGE.jobLines,
                label: 'Client',
                target: billable_fixture_js_1.BILLABLE.client,
            },
            { kind: 'addField', entity: billed_charge_fixture_js_1.CHARGE.jobLines, field: rate },
            {
                kind: 'addField',
                entity: billed_charge_fixture_js_1.CHARGE.jobLines,
                field: { label: 'Highest rate', type: 'decimal', scale: 2 },
            },
            {
                kind: 'addField',
                entity: billed_charge_fixture_js_1.CHARGE.jobLines,
                field: { label: 'Note', type: 'text' },
            },
        ],
    }),
];
exports.START = step('A line starts at the rate of its client', {
    kind: 'declareStartingValue',
    entity: billed_charge_fixture_js_1.CHARGE.jobLines,
    fieldId: exports.RATE,
    from: `${exports.N}relation.${exports.LINES}_client ${exports.N}field.custom_client_agreed_rate`,
});
const V = 'v6';
const stored = (fieldId) => ({
    schemaVersion: V,
    kind: 'field',
    fieldId,
    select: 'value',
});
exports.CEILING = step('Never above the highest rate', {
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: V,
        ruleId: `${exports.N}rule.custom_highest_rate`,
        targetId: billed_charge_fixture_js_1.CHARGE.jobLines,
        boundOperationIds: ['create', 'update'].map((one) => `${exports.N}operation.${exports.LINES}_${one}`),
        trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
        absence: { kind: 'validationThreeValued', schemaVersion: V },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'The rate is above the highest rate.',
        fieldAnchors: [exports.RATE],
        predicate: {
            kind: 'comparison',
            schemaVersion: V,
            operator: 'lessThanOrEqual',
            left: stored(exports.RATE),
            right: stored(`${exports.N}field.${exports.LINES}_highest_rate`),
        },
    },
});
