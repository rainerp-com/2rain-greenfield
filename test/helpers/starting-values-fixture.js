"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ITEM_STEPS = exports.ITEMS_TOTAL = exports.itemRule = exports.ITEM_TYPES = exports.ITEM_PRICE = exports.STARTING_RULES = exports.STARTING_SETUP = exports.DEAR_ITEMS = exports.PAYER_STEPS = exports.CALL_OUT = exports.sellingRule = exports.hourlyRule = exports.OWN_PRICE = exports.SELLING = exports.HOURLY = exports.PARTS_TOTAL = exports.AMOUNT = exports.LABOUR = exports.DOOR_STEPS = exports.CALLS = exports.ENQUIRIES = exports.startingPatches = exports.changeSet = exports.BANDS = exports.MATERIALS = exports.PARTS = exports.JOBS = exports.field = exports.relation = exports.entity = void 0;
/**
 * LOOKUP-KEEP-1: jobs that start at their customer's hourly price, and parts
 * that sell at their cost with a mark-up from the owner's own table. Test
 * words only: no runtime code knows them. All numbers are invented.
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const N = 'northstar.app:';
const entity = (local) => `${N}entity.${local}`;
exports.entity = entity;
const relation = (local) => `${N}relation.${local}`;
exports.relation = relation;
const field = (local) => `${N}field.${local}`;
exports.field = field;
exports.JOBS = 'custom_jobs';
exports.PARTS = `${exports.JOBS}_lines`;
exports.MATERIALS = 'custom_materials';
exports.BANDS = 'custom_markups';
const changeSet = (patches) => ({
    kind: 'changeSet',
    patches,
});
exports.changeSet = changeSet;
const cad = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'fixed', code: 'CAD' },
});
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const total = (label, on, relationId, of) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, exports.entity)(on),
    value: {
        kind: 'total',
        label,
        relationId: (0, exports.relation)(relationId),
        operator: 'sum',
        aggregandFieldId: (0, exports.field)(of),
    },
});
/** The types, links and fields, before any field starts from another one. */
const startingPatches = () => [
    { kind: 'addField', entity: (0, exports.entity)('party'), field: cad('Hourly price') },
    type('Jobs', [
        cad('Hourly price'),
        { label: 'Hours', type: 'decimal', scale: 2 },
        cad('Labour'),
        { label: 'Note', type: 'text' },
    ]),
    {
        kind: 'addLink',
        entity: (0, exports.entity)(exports.JOBS),
        target: (0, exports.entity)('party'),
        label: 'Customer',
        required: false,
    },
    type('Markups', [
        cad('Cost up to'),
        { label: 'Percent', type: 'decimal', scale: 2 },
    ]),
    type('Materials', [cad('Cost'), cad('List price')]),
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)(exports.JOBS),
        label: 'Parts',
        fields: [
            { label: 'Task', type: 'text' },
            { label: 'Quantity', type: 'decimal', scale: 2 },
            cad('Selling price'),
            cad('Amount'),
        ],
    },
    {
        kind: 'addLink',
        entity: (0, exports.entity)(exports.PARTS),
        target: (0, exports.entity)(exports.MATERIALS),
        label: 'Material',
        required: false,
    },
];
exports.startingPatches = startingPatches;
const product = (on, result, price, count) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, exports.entity)(on),
    value: {
        kind: 'derived',
        fieldId: (0, exports.field)(`${on}_${result}`),
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: (0, exports.field)(`${on}_${price}`) },
            right: { kind: 'field', fieldId: (0, exports.field)(`${on}_${count}`) },
        },
    },
});
/** A button that makes a record, and a step that opens one: calls, which
 * start at their customer's price as jobs do. */
exports.ENQUIRIES = 'custom_enquiries';
exports.CALLS = 'custom_calls';
const toCustomer = (of) => ({
    kind: 'addLink',
    entity: (0, exports.entity)(of),
    target: (0, exports.entity)('party'),
    label: 'Customer',
    required: true,
});
const DOORS = (0, exports.changeSet)([
    type('Enquiries', []),
    toCustomer(exports.ENQUIRIES),
    {
        kind: 'declareLifecycle',
        entity: (0, exports.entity)(exports.ENQUIRIES),
        initial: 'New',
        states: [{ label: 'New' }, { label: 'Accepted', role: 'success' }],
        transitions: [{ label: 'Accept', from: 'New', to: 'Accepted' }],
    },
    type('Calls', [cad('Hourly price')]),
    {
        kind: 'declareLifecycle',
        entity: (0, exports.entity)(exports.CALLS),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Priced', role: 'success' }],
        transitions: [{ label: 'Set price', from: 'Open', to: 'Priced' }],
    },
    // The action asks for the price; nobody has to approve it.
    ...[
        { argumentFields: [(0, exports.field)(`${exports.CALLS}_hourly_price`)] },
        { required: false },
    ].map((more) => ({
        kind: 'requireApproval',
        entity: (0, exports.entity)(exports.CALLS),
        action: 'Set price',
        ...more,
    })),
    toCustomer(exports.CALLS),
    {
        kind: 'addLink',
        entity: (0, exports.entity)(exports.CALLS),
        target: (0, exports.entity)(exports.ENQUIRIES),
        label: 'Enquiry',
        required: false,
    },
]);
const MAKE_CALL = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make call',
    source: (0, exports.entity)(exports.ENQUIRIES),
    target: {
        kind: 'create',
        entity: (0, exports.entity)(exports.CALLS),
        backLink: (0, exports.relation)(`${exports.CALLS}_enquiry`),
        header: ['name', 'customer'].map((one) => {
            const at = one === 'name' ? exports.field : exports.relation;
            return { from: at(`${exports.ENQUIRIES}_${one}`), to: at(`${exports.CALLS}_${one}`) };
        }),
        repeat: 'eachPress',
    },
};
/** "Accept opens a call", as the form drafts it. */
const opensCall = (authored) => {
    const targets = (0, index_js_2.openedRecordTargets)((0, index_js_1.normalizeApplicationPackage)(structuredClone(authored)));
    const target = targets.find((t) => t.entityId === (0, exports.entity)(exports.ENQUIRIES) &&
        t.opens.id === (0, exports.entity)(exports.CALLS) &&
        t.action === 'Accept');
    if (!target)
        throw new Error('NOT OFFERED: Accept opens a call');
    return (0, index_js_2.draftOpenedRecord)(targets, target.operation, {
        record: target.opens.id,
        link: target.links[0].id,
        copies: target.header.flatMap((fill) => {
            const from = fill.from.find((one) => one.label === fill.label);
            return from ? [{ to: fill.id, from: from.id }] : [];
        }),
    });
};
exports.DOOR_STEPS = [
    { name: 'Enquiries and calls', draft: () => DOORS },
    {
        name: 'A call starts at the price of its customer',
        draft: () => ({
            kind: 'declareStartingValue',
            entity: (0, exports.entity)(exports.CALLS),
            fieldId: (0, exports.field)(`${exports.CALLS}_hourly_price`),
            from: `${(0, exports.relation)(`${exports.CALLS}_customer`)} ${exports.OWN_PRICE}`,
        }),
    },
    { name: 'An enquiry makes a call', draft: () => MAKE_CALL },
    { name: 'Accept opens a call', draft: opensCall },
];
exports.LABOUR = product(exports.JOBS, 'labour', 'hourly_price', 'hours');
exports.AMOUNT = product(exports.PARTS, 'amount', 'selling_price', 'quantity');
exports.PARTS_TOTAL = total('Parts total', exports.JOBS, `${exports.PARTS}_parent`, `${exports.PARTS}_amount`);
exports.HOURLY = (0, exports.field)(`${exports.JOBS}_hourly_price`);
exports.SELLING = (0, exports.field)(`${exports.PARTS}_selling_price`);
exports.OWN_PRICE = (0, exports.field)('custom_party_hourly_price');
exports.hourlyRule = {
    kind: 'declareStartingValue',
    entity: (0, exports.entity)(exports.JOBS),
    fieldId: exports.HOURLY,
    from: `${(0, exports.relation)(`${exports.JOBS}_customer`)} ${exports.OWN_PRICE}`,
    otherwiseAmount: '95.00',
};
exports.sellingRule = {
    kind: 'declareStartingValue',
    entity: (0, exports.entity)(exports.PARTS),
    fieldId: exports.SELLING,
    from: `${(0, exports.relation)(`${exports.PARTS}_material`)} ${(0, exports.field)(`${exports.MATERIALS}_cost`)}`,
    markUp: [
        (0, exports.entity)(exports.BANDS),
        (0, exports.field)(`${exports.BANDS}_cost_up_to`),
        (0, exports.field)(`${exports.BANDS}_percent`),
    ].join(' '),
    atLeast: `${(0, exports.relation)(`${exports.PARTS}_material`)} ${(0, exports.field)(`${exports.MATERIALS}_list_price`)}`,
};
/** Another price of a job, which looks at a second link where there is none. */
exports.CALL_OUT = (0, exports.field)(`${exports.JOBS}_call_out_price`);
exports.PAYER_STEPS = [
    {
        name: 'Who else pays for a job',
        draft: () => (0, exports.changeSet)([
            {
                kind: 'addLink',
                entity: (0, exports.entity)(exports.JOBS),
                target: (0, exports.entity)('party'),
                label: 'Payer',
                required: false,
            },
            {
                kind: 'addField',
                entity: (0, exports.entity)(exports.JOBS),
                field: cad('Call out price'),
            },
        ]),
    },
    {
        name: 'A call out starts at the price of the customer, or of the payer',
        draft: () => ({
            kind: 'declareStartingValue',
            entity: (0, exports.entity)(exports.JOBS),
            fieldId: exports.CALL_OUT,
            from: `${(0, exports.relation)(`${exports.JOBS}_customer`)} ${exports.OWN_PRICE}`,
            otherwise: `${(0, exports.relation)(`${exports.JOBS}_payer`)} ${exports.OWN_PRICE}`,
        }),
    },
];
/** How many parts of a job sell above 30.00: it tells the price as well. */
exports.DEAR_ITEMS = {
    name: 'How many items are dear',
    draft: () => ({
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, exports.entity)(exports.JOBS),
        value: {
            kind: 'total',
            label: 'Dear items',
            relationId: (0, exports.relation)(`${exports.PARTS}_parent`),
            operator: 'count',
            where: [{ fieldId: exports.ITEM_PRICE, operator: 'greaterThan', value: '30' }],
        },
    }),
};
/** The same as steps an owner takes one after the other. */
exports.STARTING_SETUP = [
    {
        name: 'Jobs, materials and mark-ups',
        draft: () => (0, exports.changeSet)((0, exports.startingPatches)()),
    },
    {
        name: 'What the labour and a part come to',
        draft: () => (0, exports.changeSet)([exports.LABOUR, exports.AMOUNT, exports.PARTS_TOTAL]),
    },
];
exports.STARTING_RULES = [
    { name: 'A part sells at its cost and a mark-up', draft: () => exports.sellingRule },
    {
        name: 'A job starts at the price of its customer',
        draft: () => exports.hourlyRule,
    },
];
/** A second price of a part, made of what the item itself costs to buy. */
exports.ITEM_PRICE = (0, exports.field)(`${exports.PARTS}_item_price`);
const itemLink = (0, exports.relation)(`${exports.PARTS}_item`);
exports.ITEM_TYPES = (0, exports.changeSet)([
    {
        kind: 'addLink',
        entity: (0, exports.entity)(exports.PARTS),
        target: (0, exports.entity)('item'),
        label: 'Item',
        required: false,
    },
    { kind: 'addField', entity: (0, exports.entity)(exports.PARTS), field: cad('Item price') },
    { kind: 'addField', entity: (0, exports.entity)(exports.PARTS), field: cad('Item amount') },
]);
exports.itemRule = {
    kind: 'declareStartingValue',
    entity: (0, exports.entity)(exports.PARTS),
    fieldId: exports.ITEM_PRICE,
    from: `${itemLink} ${(0, exports.field)('item_standard_cost_cad')}`,
    markUp: exports.sellingRule.markUp,
    atLeast: `${itemLink} ${(0, exports.field)('item_price_cad')}`,
};
exports.ITEMS_TOTAL = total('Items total', exports.JOBS, `${exports.PARTS}_parent`, `${exports.PARTS}_item_amount`);
exports.ITEM_STEPS = [
    { name: 'Parts that are items', draft: () => exports.ITEM_TYPES },
    { name: 'An item sells at its cost and a mark-up', draft: () => exports.itemRule },
    {
        name: 'What an item comes to',
        draft: () => product(exports.PARTS, 'item_amount', 'item_price', 'quantity'),
    },
    { name: 'What the items come to', draft: () => exports.ITEMS_TOTAL },
];
