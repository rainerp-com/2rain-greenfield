"use strict";
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
exports.needsPhoto = exports.needsPrice = exports.needsTask = exports.rulesOn = exports.extraTypes = exports.extraPatches = exports.ASK = exports.EXTRA_PHOTOS = exports.EXTRA_PRICE = exports.EXTRA_TASKS = exports.EXTRAS = exports.EXTRA = exports.compiledPrice = exports.pricedFill = exports.prices = exports.currencies = exports.money = exports.PRICE = exports.PRICE_TO = exports.PRICE_FROM = void 0;
/**
 * JOB-GAPS-276: a ready-made list with prices and the record it fills, on the
 * Pattern and Sheet of the older fills; and Extras, whose action needs a price,
 * a task and a photo. The words are a test case only (rule 17).
 */
const field_member_draft_js_1 = require("../../packages/customization/src/field-member-draft.js");
const bom_fill_fixture_js_1 = require("./bom-fill-fixture.js");
const line_fill_fixture_js_1 = require("./line-fill-fixture.js");
exports.PRICE_FROM = (0, line_fill_fixture_js_1.field)('pattern_lines_price');
exports.PRICE_TO = (0, line_fill_fixture_js_1.field)('sheet_lines_price');
exports.PRICE = { from: exports.PRICE_FROM, to: exports.PRICE_TO };
const addField = (entity, one) => ({
    kind: 'addField',
    entity: (0, line_fill_fixture_js_1.id)('entity', entity),
    field: one,
});
const money = (label, more = {}) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
    ...more,
});
exports.money = money;
exports.currencies = ['pattern', 'sheet'].map((entity) => addField(entity, { label: 'Currency', type: 'currency' }));
/** The currency on both records and a price on both lists. */
exports.prices = [
    ...exports.currencies,
    addField('pattern_lines', (0, exports.money)('Price')),
    addField('sheet_lines', (0, exports.money)('Price')),
];
const pricedFill = (over = {}) => (0, bom_fill_fixture_js_1.fillMember)({ amounts: [exports.PRICE], ...over });
exports.pricedFill = pricedFill;
exports.compiledPrice = {
    ...exports.PRICE,
    label: 'Price',
    fromCurrency: { kind: 'record', fieldId: (0, line_fill_fixture_js_1.field)('pattern_currency') },
    toCurrency: { kind: 'record', fieldId: (0, line_fill_fixture_js_1.field)('sheet_currency') },
};
exports.EXTRA = 'custom_extras';
exports.EXTRAS = (0, line_fill_fixture_js_1.id)('entity', 'extras');
exports.EXTRA_TASKS = (0, line_fill_fixture_js_1.relation)('extras_lines_parent');
exports.EXTRA_PRICE = (0, line_fill_fixture_js_1.field)('extras_price');
exports.EXTRA_PHOTOS = (0, line_fill_fixture_js_1.id)('field', 'custom_extras_photos');
exports.ASK = (0, line_fill_fixture_js_1.id)('operation', 'extras_action_ask');
/** The type, its list of tasks, its photos and its actions. */
const extraPatches = (label) => {
    const type = (0, line_fill_fixture_js_1.id)('entity', label.toLowerCase());
    return [
        {
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency' },
                (0, exports.money)('Price'),
            ],
        },
        {
            kind: 'addLineTable',
            entity: type,
            label: 'Tasks',
            fields: [{ label: 'Task', type: 'text' }],
        },
        ...(0, field_member_draft_js_1.documentFieldMembers)(type, 'Photos', {
            maxCount: 2,
            accepted: 'images',
        }),
        {
            kind: 'declareLifecycle',
            entity: type,
            initial: 'New',
            states: [{ label: 'New' }, { label: 'Waiting' }, { label: 'In order' }],
            transitions: [
                { label: 'Ask', from: 'New', to: 'Waiting' },
                { label: 'Ask again', from: 'In order', to: 'Waiting' },
                { label: 'In order', from: 'New', to: 'In order' },
            ],
        },
    ];
};
exports.extraPatches = extraPatches;
exports.extraTypes = {
    kind: 'changeSet',
    patches: (0, exports.extraPatches)('Extras'),
};
/** The three rules, on a type of that name. */
const rulesOn = (label) => {
    const local = label.toLowerCase();
    const on = (action, requires) => ({
        kind: 'guardMove',
        entity: (0, line_fill_fixture_js_1.id)('entity', local),
        action,
        requires,
    });
    return [
        on('Ask', { kind: 'hasLine', lines: (0, line_fill_fixture_js_1.relation)(`${local}_lines_parent`) }),
        on('Ask', { kind: 'numberGiven', field: (0, line_fill_fixture_js_1.field)(`${local}_price`) }),
        on('In order', {
            kind: 'filesGiven',
            field: (0, line_fill_fixture_js_1.id)('field', `custom_${local}_photos`),
        }),
    ];
};
exports.rulesOn = rulesOn;
_a = (0, exports.rulesOn)('Extras'), exports.needsTask = _a[0], exports.needsPrice = _a[1], exports.needsPhoto = _a[2];
