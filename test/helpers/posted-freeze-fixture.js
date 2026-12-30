"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pieceNote = exports.job = exports.JOB = exports.serviceLineStages = exports.serviceInvoice = exports.CHARGE_BLOCK_REVISED = exports.chargeLineStages = exports.CHARGE_BLOCK = exports.billLineApproval = exports.invoiceLineStages = exports.chargeNote = void 0;
const line_pricing_fixture_js_1 = require("./line-pricing-fixture.js");
/**
 * POSTED-FREEZE-1: the Customize changes that open each route by which a
 * value of an issued document could change after issue. Everything is an
 * owner-built record type; the names are examples only.
 *
 * - Priced invoice: its lines get their own stages. "Deliver" carries the
 *   line Amount as a move argument (a typed value), "Note" carries the line
 *   Item (a value nothing bills). Each argument is declared by an approval
 *   that is then taken off, so the move is an ordinary one that carries it.
 * - Priced bill: edits of its lines need an approval while the bill is Open.
 * - Charge note: a third receivable document whose line Amount is set by a
 *   calculation from Quantity x Unit price; its lines' "Recount" move
 *   carries the Quantity.
 * - Job: a header with a stored total of its lines' Hours, whose own edits
 *   and whose lines' edits need an approval while it is In progress (F1).
 */
const lines = (kind) => (0, line_pricing_fixture_js_1.entity)(`${kind}_lines`);
const lineField = (kind, name) => (0, line_pricing_fixture_js_1.field)(`${kind}_lines_${name}`);
/** A third open-item document type, the invoice's shape under another name. */
const chargeNote = () => JSON.parse(JSON.stringify((0, line_pricing_fixture_js_1.pricedDocument)('priced_invoice'))
    .replaceAll('priced_invoice', 'charge_note')
    .replaceAll('Priced invoice', 'Charge note')
    .replaceAll('"PI"', '"CN"'));
exports.chargeNote = chargeNote;
const argumentMove = (kind, action, fieldIds) => [
    {
        kind: 'requireApproval',
        entity: lines(kind),
        action,
        argumentFields: fieldIds,
    },
    { kind: 'requireApproval', entity: lines(kind), action, required: false },
];
const invoiceLineStages = () => [
    {
        kind: 'declareLifecycle',
        entity: lines('priced_invoice'),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Delivered' }, { label: 'Noted' }],
        transitions: [
            { label: 'Deliver', from: 'Planned', to: 'Delivered' },
            { label: 'Note', from: 'Planned', to: 'Noted' },
        ],
    },
    ...argumentMove('priced_invoice', 'Deliver', [
        lineField('priced_invoice', 'amount'),
    ]),
    ...argumentMove('priced_invoice', 'Note', [
        lineField('priced_invoice', 'item'),
    ]),
];
exports.invoiceLineStages = invoiceLineStages;
const billLineApproval = () => [
    {
        kind: 'requireApproval',
        entity: lines('priced_bill'),
        changes: true,
        whileIn: ['Open'],
        requesterMayDecide: true,
    },
];
exports.billLineApproval = billLineApproval;
exports.CHARGE_BLOCK = {
    logicBlockId: 'charge-note-line-amount',
    label: 'Charge line amount',
    description: 'The amount of a charge line is its quantity at its price.',
    inputs: [
        { key: 'quantity', label: 'Quantity (thousandths)', type: 'integer' },
        { key: 'price', label: 'Unit price (cents)', type: 'integer' },
    ],
    // POSTING-RULES-2 (POSTED-FREEZE-1 review M-b): a second output nothing
    // bills, so a revised calculation's kept amount is seen beside it.
    outputs: [
        { key: 'amount', label: 'Amount (cents)', type: 'integer' },
        { key: 'handling', label: 'Handling (cents)', type: 'integer' },
    ],
    body: 'const amount = Math.round(input.quantity * input.price / 1000); return { amount, handling: Math.round(amount / 10) };',
    examples: [
        {
            label: 'Two at 10.00',
            input: { quantity: 2000, price: 1000 },
            output: { amount: 2000, handling: 200 },
        },
    ],
    uses: [
        {
            entityId: lines('charge_note'),
            inputs: [
                {
                    port: 'quantity',
                    fieldId: lineField('charge_note', 'quantity'),
                    decimals: 3,
                },
                {
                    port: 'price',
                    fieldId: lineField('charge_note', 'unit_price'),
                    decimals: 2,
                },
            ],
            sets: [
                {
                    port: 'amount',
                    fieldId: lineField('charge_note', 'amount'),
                    when: 'always',
                    decimals: 2,
                },
                {
                    port: 'handling',
                    fieldId: lineField('charge_note', 'handling'),
                    when: 'always',
                    decimals: 2,
                },
            ],
            guards: [],
        },
    ],
};
const chargeLineStages = () => [
    {
        kind: 'addField',
        entity: lines('charge_note'),
        field: { label: 'Handling', type: 'decimal', scale: 2 },
    },
    {
        kind: 'declareLifecycle',
        entity: lines('charge_note'),
        initial: 'Planned',
        states: [
            { label: 'Planned' },
            { label: 'Recounted' },
            { label: 'Renamed' },
        ],
        transitions: [
            { label: 'Recount', from: 'Planned', to: 'Recounted' },
            { label: 'Rename', from: 'Planned', to: 'Renamed' },
        ],
    },
    ...argumentMove('charge_note', 'Recount', [
        lineField('charge_note', 'quantity'),
    ]),
    ...argumentMove('charge_note', 'Rename', [lineField('charge_note', 'item')]),
];
exports.chargeLineStages = chargeLineStages;
/**
 * Review M1: the charge calculation's next version, approved after a note
 * was issued (a handling charge doubles every amount).
 */
exports.CHARGE_BLOCK_REVISED = {
    ...exports.CHARGE_BLOCK,
    label: 'Charge line amount with handling',
    body: 'const amount = Math.round(input.quantity * input.price * 2 / 1000); return { amount, handling: Math.round(amount / 10) };',
    examples: [
        {
            label: 'Two at 10.00, doubled',
            input: { quantity: 2000, price: 1000 },
            output: { amount: 4000, handling: 400 },
        },
    ],
};
const ledgerRole = (name) => 'northstar.ledger:role.' + name;
/**
 * Review R1: an invoice whose lines choose their account (the platform adds
 * the line's "Posting role") and are recognized over time (it adds
 * "Recognize from" and "Recognize until"), the invoice's shape otherwise.
 */
const serviceInvoice = () => {
    const patches = JSON.parse(JSON.stringify((0, line_pricing_fixture_js_1.pricedDocument)('priced_invoice'))
        .replaceAll('priced_invoice', 'service_invoice')
        .replaceAll('Priced invoice', 'Service invoice')
        .replaceAll('"PI"', '"SI"'));
    const posting = patches.find((patch) => patch.kind === 'declareOpenItemPosting');
    posting.allowedRoleIds = [ledgerRole('other_income'), ledgerRole('revenue')];
    posting.defaultRoleId = ledgerRole('revenue');
    posting.lineChoosesAccount = true;
    posting.recognizeOverTime = 'endDate';
    return patches;
};
exports.serviceInvoice = serviceInvoice;
/** Its lines' stages: "Retype" carries the role, "Extend" the end date. */
const serviceLineStages = () => [
    {
        kind: 'declareLifecycle',
        entity: lines('service_invoice'),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Retyped' }, { label: 'Extended' }],
        transitions: [
            { label: 'Retype', from: 'Planned', to: 'Retyped' },
            { label: 'Extend', from: 'Planned', to: 'Extended' },
        ],
    },
    ...argumentMove('service_invoice', 'Retype', [
        lineField('service_invoice', 'posting_role'),
    ]),
    ...argumentMove('service_invoice', 'Extend', [
        lineField('service_invoice', 'recognize_until'),
    ]),
];
exports.serviceLineStages = serviceLineStages;
exports.JOB = (0, line_pricing_fixture_js_1.entity)('freeze_job');
const job = () => [
    {
        kind: 'addRecordType',
        label: 'Freeze job',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Hours done', type: 'decimal', scale: 2 },
        ],
    },
    {
        kind: 'addLineTable',
        entity: exports.JOB,
        label: 'Lines',
        fields: [
            { label: 'Task', type: 'text' },
            { label: 'Hours', type: 'decimal', scale: 2, required: true },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.JOB,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'In progress' }],
        transitions: [{ label: 'Start', from: 'Draft', to: 'In progress' }],
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.JOB,
        value: {
            kind: 'total',
            label: 'Sum of Hours (Lines)',
            relationId: (0, line_pricing_fixture_js_1.relation)('freeze_job_lines_parent'),
            operator: 'sum',
            aggregandFieldId: lineField('freeze_job', 'hours'),
        },
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.JOB,
        value: {
            kind: 'derived',
            fieldId: (0, line_pricing_fixture_js_1.field)('freeze_job_hours_done'),
            expression: { kind: 'value', label: 'Sum of Hours (Lines)' },
        },
    },
    {
        kind: 'requireApproval',
        entity: exports.JOB,
        changes: true,
        whileIn: ['In progress'],
        requesterMayDecide: true,
    },
    {
        kind: 'requireApproval',
        entity: lines('freeze_job'),
        changes: true,
        whileIn: ['In progress'],
        requesterMayDecide: true,
    },
];
exports.job = job;
/**
 * Ruling 3: a receivable document whose billed Amount is a stored total of
 * its Pieces (a line table that is not the item's lines), with stages on
 * the pieces. The compiler refuses it (a stored value never totals lines of
 * an open item's document).
 */
const pieceNote = () => {
    const patches = JSON.parse(JSON.stringify((0, line_pricing_fixture_js_1.pricedDocument)('priced_invoice'))
        .replaceAll('priced_invoice', 'piece_note')
        .replaceAll('Priced invoice', 'Piece note')
        .replaceAll('"PI"', '"PN"'));
    const header = patches[0];
    header.fields.push({
        label: 'Amount',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
    });
    const item = patches.find((patch) => patch.kind === 'declareOpenItem');
    delete item.lines;
    item.amountField = (0, line_pricing_fixture_js_1.field)('piece_note_amount');
    const pieces = (0, line_pricing_fixture_js_1.entity)('piece_note_pieces');
    return [
        ...patches,
        {
            kind: 'addLineTable',
            entity: (0, line_pricing_fixture_js_1.entity)('piece_note'),
            label: 'Pieces',
            fields: [
                { label: 'Piece', type: 'text' },
                {
                    label: 'Value',
                    type: 'money',
                    currency: { kind: 'stored', fieldLabel: 'Currency' },
                    required: true,
                },
            ],
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, line_pricing_fixture_js_1.entity)('piece_note'),
            value: {
                kind: 'total',
                label: 'Sum of Value (Pieces)',
                relationId: (0, line_pricing_fixture_js_1.relation)('piece_note_pieces_parent'),
                operator: 'sum',
                aggregandFieldId: (0, line_pricing_fixture_js_1.field)('piece_note_pieces_value'),
            },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, line_pricing_fixture_js_1.entity)('piece_note'),
            value: {
                kind: 'derived',
                fieldId: (0, line_pricing_fixture_js_1.field)('piece_note_amount'),
                expression: { kind: 'value', label: 'Sum of Value (Pieces)' },
            },
        },
        {
            kind: 'declareLifecycle',
            entity: pieces,
            initial: 'Planned',
            states: [{ label: 'Planned' }, { label: 'Revalued' }],
            transitions: [{ label: 'Revalue', from: 'Planned', to: 'Revalued' }],
        },
    ];
};
exports.pieceNote = pieceNote;
