"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.bookIt = exports.BOOK_IT = exports.makes = exports.onePaper = exports.looseBills = exports.D = exports.application = exports.PLAIN = exports.make = exports.papers = exports.link = exports.R = exports.id = void 0;
exports.billFirstDesign = billFirstDesign;
exports.looseArrivals = looseArrivals;
exports.looseReturns = looseReturns;
exports.besideOthers = besideOthers;
exports.step = step;
/**
 * BILL-FIRST-1: a business of made-up names, set up in Customize only. The
 * supplier's paper comes first ("Reed papers"); an order, an arrival and the
 * supplier's bill are made from it, each with the company's own button. No
 * runtime code knows one of these names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const canonical_model_1 = require("@north-star/canonical-model");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const NS = 'northstar.app';
const id = (kind, local) => `${NS}:${kind}.${local}`;
exports.id = id;
exports.R = {
    paper: 'custom_reed_papers',
    order: 'custom_reed_orders',
    arrival: 'custom_reed_arrivals',
    bill: 'custom_reed_bills',
};
const entity = (local) => (0, exports.id)('entity', local);
const field = (local) => (0, exports.id)('field', local);
const relation = (local) => (0, exports.id)('relation', local);
const PRICE = { type: 'exactDecimal', precision: 38, scale: 18 };
const COUNT = { type: 'exactDecimal', precision: 29, scale: 9 };
const MONEY = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const TAX_CODE = { type: 'code', maximumLength: 32 };
const required = (label, of) => ({
    label,
    ...of,
    required: true,
});
const link = (from, label, target, must = true) => ({
    kind: 'addLink',
    entity: entity(from),
    label,
    target: entity(target),
    required: must,
});
exports.link = link;
const drafted = (authored, change, what) => {
    strict_1.default.ok(change, what);
    return (0, part_for_record_designs_js_1.changed)(authored, change);
};
const base = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const ordering = (authored, withPlace) => {
    const made = drafted(authored, (0, index_js_1.draftLinkedDocument)(authored, entity('location'), 'Reed orders', 'exactDecimal', {
        linesLabel: 'Lines',
        valueLabel: 'Ordered',
        columns: [
            { label: 'Unit', format: 'shortCode' },
            { label: 'Unit price', format: 'exactDecimal' },
            { label: 'Amount', format: 'money' },
        ],
        headerReference: { target: entity('party'), label: 'Supplier' },
        reference: { target: entity('item'), label: 'Product' },
        stock: 'supply',
    }), 'orders');
    return withPlace
        ? (0, part_for_record_designs_js_1.changed)(made, (0, exports.link)(`${exports.R.order}_lines`, 'Place', 'location', false))
        : made;
};
/** The paper: what the supplier sent, line by line. */
const papers = (authored, taxed = false) => (0, part_for_record_designs_js_1.changed)(authored, {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Reed papers',
            companyOwnership: 'entityOwned',
            companyAccessIndex: canonical_model_1.COMPANY_ACCESS_INDEX,
            fields: [
                required('Name', { type: 'text' }),
                required('Currency', { type: 'currency' }),
                required('Number', { type: 'text' }),
                required('Dated', { type: 'date' }),
                required('Came on', { type: 'date' }),
            ],
        },
        (0, exports.link)(exports.R.paper, 'Location', 'location'),
        (0, exports.link)(exports.R.paper, 'Supplier', 'party'),
        {
            kind: 'addLineTable',
            entity: entity(exports.R.paper),
            label: 'Lines',
            fields: [
                required('Description', { type: 'text' }),
                required('Quantity', COUNT),
                required('Unit', { type: 'code', maximumLength: 32 }),
                required('Unit price', PRICE),
                required('Amount', MONEY),
                ...(taxed ? [{ label: 'Tax code', ...TAX_CODE }] : []),
            ],
        },
        (0, exports.link)(`${exports.R.paper}_lines`, 'Product', 'item'),
        (0, exports.link)(`${exports.R.paper}_lines`, 'Place', 'location'),
        {
            kind: 'declareLifecycle',
            entity: entity(exports.R.paper),
            initial: 'Entered',
            states: [
                { label: 'Entered' },
                { label: 'Checked' },
                { label: 'Booked', role: 'success' },
                { label: 'By hand' },
                { label: 'Bill void' },
            ],
            transitions: [
                { label: 'Check', from: 'Entered', to: 'Checked' },
                { label: 'Book it', from: 'Checked', to: 'Booked' },
                { label: 'Go by hand', from: 'Checked', to: 'By hand' },
                { label: 'Take back', from: 'Booked', to: 'Bill void' },
            ],
        },
    ],
});
exports.papers = papers;
const arrivals = (authored) => drafted(authored, (0, index_js_1.draftLinkedDocument)(authored, entity('location'), 'Reed arrivals', 'exactDecimal', {
    linesLabel: 'Lines',
    valueLabel: 'Received',
    columns: [{ label: 'Amount', format: 'money' }],
    headerReference: { target: entity(exports.R.order), label: 'Order' },
    reference: { target: entity('item'), label: 'Product' },
    stock: 'receiveAgainstSupplyWithCost',
}), 'arrivals');
const bills = (authored) => drafted(authored, (0, index_js_1.draftReceiptPayable)(authored, 'Reed bills', {
    target: entity(`${exports.R.arrival}_lines`),
    account: entity('party'),
    product: entity('item'),
    prefix: 'RB',
    comparison: {
        orderAccountRelationId: relation(`${exports.R.order}_supplier`),
        orderUnitPriceFieldId: field(`${exports.R.order}_lines_unit_price`),
    },
}), 'bills');
const pairs = (kind, from, to, map) => map.map(([a, b]) => ({
    from: (0, exports.id)(kind, `${from}_${a}`),
    to: (0, exports.id)(kind, `${to}_${b}`),
}));
const make = (label, from, to, back, header, lines, stamp, repeat = 'once') => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: entity(from),
    target: {
        kind: 'create',
        entity: entity(to),
        backLink: relation(`${to}_${back}`),
        ...(stamp && { stamp: field(`${to}_${stamp}`) }),
        header: [
            ...pairs('field', from, to, header.fields),
            ...pairs('relation', from, to, header.links),
        ],
        lines: {
            from: relation(`${from}_lines_parent`),
            to: relation(`${to}_lines_parent`),
            ...(lines.back && { backLink: relation(`${to}_lines_${lines.back}`) }),
            map: [
                ...pairs('field', `${from}_lines`, `${to}_lines`, lines.fields),
                ...pairs('relation', `${from}_lines`, `${to}_lines`, lines.links),
            ],
        },
        repeat,
    },
});
exports.make = make;
exports.PLAIN = [
    ['name', 'name'],
    ['currency', 'currency'],
];
/** How much of what came is on the bill, said on each line. */
const saysHowMuch = (authored) => [exports.R.paper, exports.R.order, exports.R.arrival]
    .flatMap((of) => [
    { label: 'Billed', type: 'decimal', scale: 9 },
    { label: 'Billed price', type: 'decimal', scale: 9 },
    { label: 'Billed amount', ...MONEY },
].map((one) => ({
    kind: 'addField',
    entity: entity(`${of}_lines`),
    field: one,
})))
    .reduce(part_for_record_designs_js_1.changed, authored);
/** The four record types and their three buttons, as a company makes them. */
function billFirstDesign({ parts = false } = {}) {
    let design = bills(arrivals(ordering((0, exports.papers)(base()), true)));
    if (parts)
        design = saysHowMuch(design);
    const part = parts
        ? [
            ['billed', 'billed'],
            ['billed_price', 'billed_price'],
            ['billed_amount', 'billed_amount'],
        ]
        : [];
    for (const patch of [
        (0, exports.link)(exports.R.order, 'Paper', exports.R.paper, false),
        (0, exports.link)(exports.R.arrival, 'Supplier', 'party', false),
        (0, exports.link)(exports.R.bill, 'Arrival', exports.R.arrival, false),
        (0, exports.make)('Make the order', exports.R.paper, exports.R.order, 'paper', {
            fields: exports.PLAIN,
            links: [
                ['location', 'location'],
                ['supplier', 'supplier'],
            ],
        }, {
            fields: [
                ['description', 'description'],
                ['quantity', 'ordered'],
                ['unit', 'unit'],
                ['unit_price', 'unit_price'],
                ['amount', 'amount'],
                ...part,
            ],
            links: [
                ['product', 'product'],
                ['place', 'place'],
            ],
        }),
        (0, exports.make)('Make the arrival', exports.R.order, exports.R.arrival, 'order', {
            fields: exports.PLAIN,
            links: [
                ['location', 'location'],
                ['supplier', 'supplier'],
            ],
        }, {
            back: 'origin',
            fields: [
                ['description', 'description'],
                ['ordered', 'received'],
                ['unit', 'unit'],
                ['unit_price', 'unit_cost'],
                ['amount', 'amount'],
                ...part,
            ],
            links: [
                ['product', 'product'],
                ['place', 'stock_location'],
            ],
        }, 'received_at'),
        (0, exports.make)('Make the bill', exports.R.arrival, exports.R.bill, 'arrival', { fields: exports.PLAIN, links: [['supplier', 'supplier']] }, {
            back: 'delivery',
            fields: [
                [parts ? 'billed' : 'received', 'billed'],
                ['unit', 'unit'],
                [parts ? 'billed_price' : 'unit_cost', 'price'],
                [parts ? 'billed_amount' : 'amount', 'amount'],
            ],
            links: [
                ['product', 'product'],
                ['origin', 'request'],
            ],
        }, undefined, 
        // Its bill may be made void, and then the arrival makes the next one.
        // Two that stand never bill the same goods: issuing asks.
        'eachPress'),
    ])
        design = (0, part_for_record_designs_js_1.changed)(design, patch);
    // A bill may then say another price, and bill a part of what came.
    if (parts)
        design = (0, part_for_record_designs_js_1.changed)(design, {
            kind: 'declareStockCosts',
            entity: entity(exports.R.bill),
            billPrice: true,
        });
    return design;
}
const application = (authored) => ({
    compiled: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored)),
});
exports.application = application;
/**
 * Goods taken in at a price without any order: the arrival names the paper. Its
 * supplier's link is added afterwards, as a company adds it.
 */
exports.D = {
    arrival: 'custom_loose_arrivals',
    bill: 'custom_loose_bills',
    sent: 'custom_loose_returns',
    again: 'custom_loose_again',
    credit: 'custom_loose_credits',
};
function looseArrivals(authored, taxed = false) {
    const made = drafted(authored, (0, index_js_1.draftLinkedDocument)(authored, entity('location'), 'Loose arrivals', 'exactDecimal', {
        linesLabel: 'Lines',
        valueLabel: 'Received',
        columns: [
            { label: 'Amount', format: 'money' },
            ...(taxed
                ? [{ label: 'Tax code', format: 'shortCode' }]
                : []),
        ],
        headerReference: { target: entity(exports.R.paper), label: 'Paper' },
        reference: { target: entity('item'), label: 'Product' },
        stock: 'receiveWithCost',
    }), 'loose arrivals');
    return (0, part_for_record_designs_js_1.changed)(made, (0, exports.link)(exports.D.arrival, 'Supplier', 'party', false));
}
/** The supplier's bill compared with such an arrival alone. */
const looseBills = (authored, more = {}) => drafted(authored, (0, index_js_1.draftReceiptPayable)(authored, 'Loose bills', {
    target: entity(`${exports.D.arrival}_lines`),
    account: entity('party'),
    product: entity('item'),
    prefix: 'LB',
    comparison: {
        arrivalAccountRelationId: relation(`${exports.D.arrival}_supplier`),
    },
    ...more,
}), 'loose bills');
exports.looseBills = looseBills;
/** Goods of such an arrival go back, come again, and are credited. */
function looseReturns(authored) {
    const back = drafted(authored, (0, index_js_1.draftRecordAdditions)(authored, entity(exports.D.arrival), {
        goodsBack: { label: 'Loose returns', againLabel: 'Loose again' },
    }), 'loose returns');
    return drafted(back, (0, index_js_1.draftSettlement)(back, 'Loose credits', {
        target: entity(exports.D.bill),
        applicationLabel: 'Loose credit uses',
        prefix: 'LC',
        creditRole: 'northstar.ledger:role.purchase_price_variance',
    }), 'loose credits');
}
/** The same supplier's paper is never dealt with twice: not while the other one
 * is booked, nor after its bill was made void, nor when it was done by hand. */
const onePaper = (authored) => ['Book it', 'Go by hand'].reduce((design, action) => (0, part_for_record_designs_js_1.changed)(design, {
    kind: 'guardMove',
    entity: entity(exports.R.paper),
    action,
    requires: {
        kind: 'noOther',
        same: [field(`${exports.R.paper}_number`), relation(`${exports.R.paper}_supplier`)],
        states: ['Booked', 'By hand', 'Bill void'],
    },
}), authored);
exports.onePaper = onePaper;
/** The paper has two more buttons: one takes other goods in with it, one sends
 * other goods back. */
function besideOthers(authored) {
    return [
        (0, exports.link)(exports.R.paper, 'Other goods', exports.D.arrival, false),
        (0, exports.link)(exports.R.paper, 'Goods back', exports.D.sent, false),
        {
            kind: 'extendLifecycle',
            entity: entity(exports.R.paper),
            states: [],
            transitions: [
                { label: 'Book with other goods', from: 'Checked', to: 'Booked' },
                { label: 'Book with goods back', from: 'Checked', to: 'Booked' },
            ],
        },
    ].reduce(part_for_record_designs_js_1.changed, authored);
}
/** One more step of an action, chosen in the form as a company chooses it. */
function step(authored, type, action, chosen) {
    const operation = (local) => (0, exports.id)('operation', local);
    return (0, part_for_record_designs_js_1.changed)(authored, (0, index_js_1.draftLinkedStep)((0, index_js_1.linkedStepTargets)(authored), {
        kind: 'addLinkedStep',
        entity: entity(type),
        action,
        operation: operation(chosen.operation),
        ...(chosen.link && { link: relation(chosen.link) }),
        ...(chosen.madeBy && { madeBy: operation(chosen.madeBy) }),
        ...(chosen.set && {
            setField: {
                fieldId: field(chosen.set),
                value: { kind: 'field', fieldId: field(chosen.day) },
            },
        }),
    }));
}
const makes = (from, to) => `${from}_${to.replace(/^custom_/u, '')}_generate`;
exports.makes = makes;
/** “Book it” on the paper does all that follows, in the order of the buttons. */
exports.BOOK_IT = [
    { operation: (0, exports.makes)(exports.R.paper, exports.R.order) },
    { operation: `${exports.R.order}_action_open`, madeBy: (0, exports.makes)(exports.R.paper, exports.R.order) },
    { operation: (0, exports.makes)(exports.R.order, exports.R.arrival), madeBy: (0, exports.makes)(exports.R.paper, exports.R.order) },
    {
        operation: `${exports.R.arrival}_update`,
        madeBy: (0, exports.makes)(exports.R.order, exports.R.arrival),
        set: `${exports.R.arrival}_received_at`,
        day: `${exports.R.paper}_came_on`,
    },
    {
        operation: `${exports.R.arrival}_action_mark_ready`,
        madeBy: (0, exports.makes)(exports.R.order, exports.R.arrival),
    },
    {
        operation: `${exports.R.arrival}_action_receive_stock`,
        madeBy: (0, exports.makes)(exports.R.order, exports.R.arrival),
    },
    { operation: (0, exports.makes)(exports.R.arrival, exports.R.bill), madeBy: (0, exports.makes)(exports.R.order, exports.R.arrival) },
    {
        operation: `${exports.R.bill}_update`,
        madeBy: (0, exports.makes)(exports.R.arrival, exports.R.bill),
        set: `${exports.R.bill}_document_date`,
        day: `${exports.R.paper}_dated`,
    },
    { operation: `${exports.R.bill}_action_issue`, madeBy: (0, exports.makes)(exports.R.arrival, exports.R.bill) },
];
const bookIt = (authored, steps = exports.BOOK_IT) => steps.reduce((design, one) => step(design, exports.R.paper, 'Book it', one), authored);
exports.bookIt = bookIt;
