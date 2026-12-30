"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.shopSteps = exports.FINISH = exports.MAKES = exports.UNDO_COST = exports.ADD_COST = exports.PHASE = exports.PROJECT = exports.UNDONE = exports.FINISHED = exports.OTHER_PAYMENT = exports.OTHER = exports.REQUEST = exports.PART = exports.WORK = exports.LIST = exports.QUOTE = exports.PAYMENT = exports.BILL = exports.TAKEN_BACK = exports.SENT_BACK = exports.RECEIPT = exports.ORDER = exports.CREDIT = exports.INVOICE = exports.SALE = void 0;
/**
 * TASKS-MAKING: the fabrication shop of the forty everyday tasks, set up from
 * a blank company by the ready-made company's own steps and by drafts of
 * Customize's own forms; no database. Quotes, parts lists, work orders,
 * requests and projects are this company's own words: nothing here is known to
 * the program (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const catalog_definition_js_1 = require("../../packages/customization/src/catalog-definition.js");
const declare_stock_costs_js_1 = require("../../packages/customization/src/apply/declare-stock-costs.js");
const finished_goods_draft_js_1 = require("../../packages/customization/src/finished-goods-draft.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const made_totals_draft_js_1 = require("../../packages/customization/src/made-totals-draft.js");
const index_js_2 = require("../../packages/domain/src/starters/index.js");
const proof_names_js_1 = require("./proof-names.js");
const starter_rounds_js_1 = require("./starter-rounds.js");
const structure_fixture_js_1 = require("./structure-fixture.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.SALE = 'custom_sales_orders';
exports.INVOICE = 'custom_customer_invoices';
exports.CREDIT = 'custom_credit_notes';
exports.ORDER = 'custom_purchase_orders';
exports.RECEIPT = 'custom_goods_receipts';
exports.SENT_BACK = 'custom_returned_to_supplier';
exports.TAKEN_BACK = 'custom_return_taken_back';
exports.BILL = 'custom_supplier_bills';
exports.PAYMENT = 'custom_supplier_payments';
exports.QUOTE = 'custom_quotes';
exports.LIST = 'custom_parts_list';
exports.WORK = 'custom_work_orders';
exports.PART = `${exports.WORK}_lines`;
exports.REQUEST = 'custom_goods_requests';
exports.OTHER = 'custom_other_bills';
exports.OTHER_PAYMENT = 'custom_other_payments';
exports.FINISHED = 'custom_finished_goods';
exports.UNDONE = 'custom_finish_undone';
exports.PROJECT = 'custom_projects';
exports.PHASE = `${exports.PROJECT}_lines`;
exports.ADD_COST = (0, declare_stock_costs_js_1.stockCostsIds)((0, proof_names_js_1.entity)(exports.OTHER), 'add').operationId;
exports.UNDO_COST = (0, declare_stock_costs_js_1.stockCostsIds)((0, proof_names_js_1.entity)(exports.OTHER), 'undo').operationId;
exports.MAKES = {
    label: 'Finished goods',
    undoLabel: 'Finish undone',
    makes: {
        item: (0, proof_names_js_1.relation)(`${exports.WORK}_makes`),
        quantity: (0, proof_names_js_1.field)(`${exports.WORK}_how_many`),
    },
};
exports.FINISH = (0, finished_goods_draft_js_1.finishedGoodsIds)('northstar.app', {
    label: exports.MAKES.label,
    undoLabel: exports.MAKES.undoLabel,
    item: exports.MAKES.makes.item,
    quantity: exports.MAKES.makes.quantity,
    addCost: exports.ADD_COST,
});
const named = { label: 'Name', type: 'text', required: true };
const currency = { label: 'Currency', type: 'currency', required: true };
const money = (label, more = {}) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
    ...more,
});
const times = (type, quantity) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(type),
    value: {
        kind: 'derived',
        fieldId: (0, proof_names_js_1.field)(`${type}_amount`),
        expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: (0, proof_names_js_1.field)(`${type}_${quantity}`) },
            right: { kind: 'field', fieldId: (0, proof_names_js_1.field)(`${type}_unit_price`) },
        },
    },
});
const keepsCurrency = (type) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(type),
    value: { kind: 'createOnly', fieldId: (0, proof_names_js_1.field)(`${type}_currency`) },
});
const total = (type, label, of) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(type),
    value: {
        kind: 'total',
        label,
        relationId: (0, proof_names_js_1.relation)(`${type}_lines_parent`),
        operator: 'sum',
        aggregandFieldId: (0, proof_names_js_1.field)(`${type}_lines_${of}`),
        showOn: ['page', 'list'],
    },
});
const drafted = (value, what) => {
    strict_1.default.ok(value, `${what}: the form refused these choices`);
    return value;
};
const addToWork = (name, boxes) => ({
    name,
    draft: (authored) => drafted((0, index_js_1.draftRecordAdditions)(authored, (0, proof_names_js_1.entity)(exports.WORK), boxes), name),
});
/** The steps of the ready-made company this shop takes, round by round. */
const TAKEN = [
    'purchase-orders',
    'goods-receipts',
    'supplier-bills',
    'supplier-payments',
    'sales-orders',
    'customer-payments',
    'customer-returns',
    'credit-notes',
    'return-credit',
    'goods-back',
];
const readyMade = () => {
    const shop = (0, starter_rounds_js_1.company)(index_js_2.DISTRIBUTION_STARTER);
    const left = shop
        .progress()
        .steps.map(({ id }) => id)
        .filter((id) => !TAKEN.includes(id));
    const rounds = [];
    for (let open = shop.ticked(left); open.length; open = shop.ticked(left)) {
        const made = shop.draft(open.map((step) => ({ step: step.id, ...step.names })));
        strict_1.default.ok(!('refusal' in made), JSON.stringify(made));
        shop.put(made.change);
        rounds.push({
            name: `The ready-made company: ${open.map(({ id }) => id).join(', ')}`,
            draft: () => made.change,
        });
    }
    return rounds;
};
/** 11: a quote, and one press that makes the order of it. */
const quotes = [
    {
        name: 'Quotes',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Quotes', [named, currency]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.QUOTE), 'Customer', (0, proof_names_js_1.entity)('party')),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.QUOTE), 'Location', (0, proof_names_js_1.entity)('location')),
            keepsCurrency(exports.QUOTE),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.QUOTE),
                label: 'Lines',
                fields: [
                    { label: 'Description', type: 'text', required: true },
                    { label: 'Ordered', type: 'decimal', scale: 2, required: true },
                    money('Unit price', { required: true }),
                    money('Amount'),
                ],
            },
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.QUOTE}_lines`), 'Product', (0, proof_names_js_1.entity)('item')),
            times(`${exports.QUOTE}_lines`, 'ordered'),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.SALE), 'Quote', (0, proof_names_js_1.entity)(exports.QUOTE), false),
        ]),
    },
    {
        name: 'A press makes the order of a quote',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Make order',
            source: (0, proof_names_js_1.entity)(exports.QUOTE),
            target: {
                kind: 'create',
                entity: (0, proof_names_js_1.entity)(exports.SALE),
                backLink: (0, proof_names_js_1.relation)(`${exports.SALE}_quote`),
                header: [
                    ...['name', 'currency'].map((one) => ({
                        from: (0, proof_names_js_1.field)(`${exports.QUOTE}_${one}`),
                        to: (0, proof_names_js_1.field)(`${exports.SALE}_${one}`),
                    })),
                    ...['customer', 'location'].map((one) => ({
                        from: (0, proof_names_js_1.relation)(`${exports.QUOTE}_${one}`),
                        to: (0, proof_names_js_1.relation)(`${exports.SALE}_${one}`),
                    })),
                ],
                lines: {
                    from: (0, proof_names_js_1.relation)(`${exports.QUOTE}_lines_parent`),
                    to: (0, proof_names_js_1.relation)(`${exports.SALE}_lines_parent`),
                    map: [
                        ...['description', 'ordered', 'unit_price', 'amount'].map((one) => ({
                            from: (0, proof_names_js_1.field)(`${exports.QUOTE}_lines_${one}`),
                            to: (0, proof_names_js_1.field)(`${exports.SALE}_lines_${one}`),
                        })),
                        {
                            from: (0, proof_names_js_1.relation)(`${exports.QUOTE}_lines_product`),
                            to: (0, proof_names_js_1.relation)(`${exports.SALE}_lines_product`),
                        },
                    ],
                },
                repeat: 'once',
            },
        }),
    },
];
/** 22 and 33: a bill for work or carriage, and what it adds to stock. */
const otherBills = [
    {
        name: 'Bills of a carrier or of another shop, which may name a work order',
        draft: () => {
            const patches = [
                ...(0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.OTHER), 'Other bills', (0, proof_names_js_1.entity)('party'), 'OB', 'debit', 'payable'),
            ];
            const posting = patches.pop();
            return (0, three_in_one_setup_js_1.set)([
                ...patches,
                (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.OTHER}_lines`), 'Work order', (0, proof_names_js_1.entity)(exports.WORK), false),
                { ...posting, costObjectLink: (0, proof_names_js_1.relation)(`${exports.OTHER}_lines_work_order`) },
            ]);
        },
    },
    {
        name: 'What such a bill charged can be added to goods',
        draft: () => ({ kind: 'declareStockCosts', entity: (0, proof_names_js_1.entity)(exports.OTHER) }),
    },
    {
        name: 'Payments of those bills',
        draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Other payments', {
            target: (0, proof_names_js_1.entity)(exports.OTHER),
            applicationLabel: 'Other payment uses',
            prefix: 'OP',
        }),
    },
];
/** 12, 25 and 33: a parts list, and work orders filled from it. */
const making = [
    { name: 'Parts lists', draft: () => (0, structure_fixture_js_1.listChange)() },
    { name: 'What a parts list makes', draft: () => (0, structure_fixture_js_1.structureMember)() },
    {
        name: 'Work orders',
        draft: (authored) => drafted((0, index_js_1.draftLinkedDocument)(authored, (0, proof_names_js_1.entity)('location'), 'Work orders', 'exactDecimal', {
            linesLabel: 'Parts',
            valueLabel: 'Needed',
            reference: { target: (0, proof_names_js_1.entity)('item'), label: 'Product' },
            stock: 'demandAndTakeWithCost',
            partReturns: true,
            recordCost: true,
        }), 'Work orders'),
    },
    addToWork('What is missing can be ordered for it', {
        orderedOn: { recordType: (0, proof_names_js_1.entity)(exports.ORDER), expected: true },
    }),
    {
        name: 'An open work order holds its parts, and waits for what is missing',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.WORK),
            states: [],
            transitions: [{ label: 'Change', from: 'Open', to: 'Draft' }],
            stock: {
                lines: (0, proof_names_js_1.relation)(`${exports.PART}_parent`),
                moves: [
                    { action: 'Open', does: 'holds' },
                    { action: 'Change', does: 'releases' },
                    { action: 'Close', does: 'releases' },
                    { action: 'Cancel', does: 'releases' },
                ],
                takeIn: ['Open'],
                waitsFrom: 'Open',
            },
        }),
    },
    {
        name: 'What a work order makes, and from which list',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WORK), 'Makes', (0, proof_names_js_1.entity)('item'), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WORK), 'List', (0, proof_names_js_1.entity)(exports.LIST), false),
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(exports.WORK),
                field: { label: 'How many', type: 'decimal', scale: 2 },
            },
        ]),
    },
    {
        name: 'Its parts come from the list, times how many',
        draft: () => ({
            kind: 'declareLineFill',
            schemaVersion: 'v6',
            recordType: (0, proof_names_js_1.entity)(exports.WORK),
            lines: (0, proof_names_js_1.relation)(`${exports.PART}_parent`),
            sourceLink: (0, proof_names_js_1.relation)(`${exports.WORK}_list`),
            sourceLines: (0, proof_names_js_1.relation)(`${exports.LIST}_lines_parent`),
            quantity: (0, proof_names_js_1.field)(`${exports.WORK}_how_many`),
            map: [
                ...[
                    ['line_number', 'line_number', false],
                    ['description', 'description', false],
                    ['qty', 'needed', true],
                ].map(([from, to, scaled]) => ({
                    from: (0, proof_names_js_1.field)(`${exports.LIST}_lines_${from}`),
                    to: (0, proof_names_js_1.field)(`${exports.PART}_${to}`),
                    scaled,
                })),
                {
                    from: (0, proof_names_js_1.relation)(`${exports.LIST}_lines_item`),
                    to: (0, proof_names_js_1.relation)(`${exports.PART}_product`),
                    scaled: false,
                },
            ],
            states: [`${proof_names_js_1.N}state.${exports.WORK}_draft`],
        }),
    },
];
const makesStock = addToWork('What it makes goes into stock', {
    finishedGoods: exports.MAKES,
});
/** 13: a request that somebody else says yes to. */
const requests = [
    {
        name: 'Requests for goods',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Goods requests', [named, currency]),
            keepsCurrency(exports.REQUEST),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.REQUEST),
                label: 'Lines',
                fields: [
                    { label: 'Description', type: 'text', required: true },
                    { label: 'Quantity', type: 'decimal', scale: 2, required: true },
                    money('Unit price', { required: true }),
                    money('Amount'),
                ],
            },
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.REQUEST}_lines`), 'Product', (0, proof_names_js_1.entity)('item')),
            times(`${exports.REQUEST}_lines`, 'quantity'),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.REQUEST),
                initial: 'Draft',
                states: [{ label: 'Draft' }, { label: 'Agreed', role: 'success' }],
                transitions: [
                    { label: 'Agree', from: 'Draft', to: 'Agreed' },
                    { label: 'Change', from: 'Agreed', to: 'Draft' },
                ],
            },
            { kind: 'requireApproval', entity: (0, proof_names_js_1.entity)(exports.REQUEST), action: 'Agree' },
        ]),
    },
    {
        name: 'What a request comes to',
        draft: () => total(exports.REQUEST, 'Total', 'amount'),
    },
];
/** 32: a project in phases, billed up to a percent. */
const projects = [
    {
        name: 'Projects',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Projects', [named, currency]),
            keepsCurrency(exports.PROJECT),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PROJECT), 'Customer', (0, proof_names_js_1.entity)('party')),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.PROJECT),
                label: 'Lines',
                fields: [
                    { label: 'Phase', type: 'text', required: true },
                    money('Agreed', { required: true }),
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.PROJECT),
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
                transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
            },
        ]),
    },
    {
        name: 'What a project comes to',
        draft: () => total(exports.PROJECT, 'Agreed price', 'agreed'),
    },
    {
        name: 'A project is billed up to a percent of its phases',
        draft: (authored) => {
            const offers = (0, index_js_1.shareBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.PROJECT) &&
                one.document === (0, proof_names_js_1.entity)(exports.INVOICE) &&
                one.amount === (0, proof_names_js_1.field)(`${exports.PHASE}_agreed`));
            strict_1.default.equal(offers.length, 1, 'one way to bill a project in shares');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill up to')
                .member;
        },
    },
    {
        name: 'What a project was billed, and what is to go',
        draft: (authored) => drafted((0, made_totals_draft_js_1.draftMadeTotal)((0, made_totals_draft_js_1.madeTotalOffers)((0, catalog_definition_js_1.catalogDefinition)(authored)), {
            entityId: (0, proof_names_js_1.entity)(exports.PROJECT),
            madeEntityId: (0, proof_names_js_1.entity)(exports.INVOICE),
            label: 'Billed in all',
            measure: 'amount',
            leftOf: 'Agreed price',
            leftLabel: 'To go',
        }), 'What a project was billed'),
    },
];
const shopSteps = () => [
    ...readyMade(),
    ...quotes,
    ...making,
    ...otherBills,
    makesStock,
    ...requests,
    ...projects,
];
exports.shopSteps = shopSteps;
