"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// FILL-FROM-FILE-2: the file-reading core and the intake. No network, no model.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const form_fill_js_1 = require("../../apps/web/src/form-fill.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const document_content_js_1 = require("../../packages/postgres-provider/src/document-content.js");
const file_intake_js_1 = require("../../packages/postgres-provider/src/file-intake.js");
const text_pdf_js_1 = require("../helpers/text-pdf.js");
const file_read_js_1 = require("../../packages/runtime/src/file-read.js");
const field = (over) => ({
    fieldId: 'northstar.app:field.custom_job_title',
    label: 'Title',
    help: null,
    kind: 'textFieldType',
    maximumLength: 120,
    precision: null,
    scale: null,
    currency: null,
    unit: null,
    options: [],
    allowedTexts: null,
    ...over,
});
const TITLE = 'northstar.app:field.custom_job_title';
const TOTAL = 'northstar.app:field.custom_job_total';
const KIND = 'northstar.app:field.custom_job_kind';
const DUE = 'northstar.app:field.custom_job_due';
const LARGE = 'northstar.app:option.custom_job_kind_large';
const FIELDS = [
    field({}),
    field({
        fieldId: TOTAL,
        label: 'Total',
        kind: 'moneyFieldType',
        maximumLength: null,
        precision: 18,
        scale: 2,
    }),
    field({
        fieldId: KIND,
        label: 'Kind',
        kind: 'enumFieldType',
        maximumLength: null,
        options: [{ id: LARGE, label: 'Large job' }],
    }),
    field({
        fieldId: DUE,
        label: 'Due',
        kind: 'dateFieldType',
        maximumLength: null,
    }),
];
const FILE = {
    fileName: 'job.pdf',
    contentType: 'application/pdf',
    bytes: new Uint8Array([1, 2]),
    pages: 1,
    tables: null,
};
const said = (o) => ({
    value: '',
    snippet: String(o.value ?? ''),
    confidence: 'sure',
    file: 1,
    page: 1,
    ...o,
});
const answer = (...objects) => (0, file_read_js_1.admitReply)(FIELDS, [FILE, FILE], JSON.stringify({ fields: objects }));
(0, node_test_1.default)('a key outside the form or a value the field refuses is dropped, and the field is named', () => {
    const got = answer(said({ key: 'f9', value: 'x' }), said({ key: TITLE, value: 'x' }), said({ key: 'f1', value: 'x'.repeat(121) }), said({ key: 'f2', value: '12.345' }), said({ key: 'f3', value: 'Huge job' }), said({ key: 'f4', value: '1.2.2026' }), said({ key: 'f1', value: 'Roof', file: 3 }), 'text');
    strict_1.default.deepEqual(got.fields, []);
    strict_1.default.deepEqual(got.unsure.map((entry) => [entry.label, entry.reason]), ['Title', 'Total', 'Kind', 'Due'].map((label) => [label, 'notAccepted']), 'a stated value the field refused was called missing from the file');
    strict_1.default.deepEqual(got.unread, []);
    const blank = answer(said({ key: 'f1', value: ' ' }), said({ key: 'f9' }));
    strict_1.default.equal(blank.unread.length, 4);
});
(0, node_test_1.default)('a value nobody is sure of stays empty and is named, never proposed', () => {
    const got = answer(said({ key: 'f1', value: 'Roof', confidence: 'unsure' }), said({ key: 'f2', value: '1200.00', snippet: 'Total 900.00' }), said({ key: 'f3', value: 'large job', snippet: 'A large job' }));
    strict_1.default.deepEqual(got.fields.map((entry) => [entry.fieldId, entry.value, entry.shown]), [[KIND, LARGE, 'Large job']], 'a value the reader was unsure of was proposed');
    strict_1.default.deepEqual(got.unsure, [
        { fieldId: TITLE, label: 'Title', reason: 'unsure' },
        { fieldId: TOTAL, label: 'Total', reason: 'notInSnippet' },
    ]);
    strict_1.default.ok(!JSON.stringify(got).includes('1200'), 'the page received a value it must not fill');
});
/** What the page shows for one field read from a PDF: its mark and readings. */
const marked = (over, value, snippet) => {
    const got = (0, file_read_js_1.admitReply)([field({ maximumLength: null, ...over })], [FILE], JSON.stringify({ fields: [said({ key: 'f1', value, snippet })] }));
    const [proposal] = got.fields;
    if (!proposal)
        return got.unsure[0]?.reason ?? 'unread';
    return proposal.check
        ? ['Check this', ...(proposal.readings ?? [])]
        : 'From file';
};
const DATE = { kind: 'dateFieldType', label: 'Visit date' };
(0, node_test_1.default)('a date that can be read two ways is never shown as certain', () => {
    for (const value of ['2026-03-04', '2026-04-03'])
        strict_1.default.deepEqual(marked(DATE, value, 'Visit date 03/04/2026'), ['Check this', '3 April 2026', '4 March 2026'], 'a guessed day and month order was shown as certain');
    strict_1.default.deepEqual(marked(DATE, '2026-04-03', '3.4.26'), [
        'Check this',
        '3 April 2026',
        '4 March 2026',
    ]);
    // Two dates in the quote: which one is meant is a guess as well.
    strict_1.default.deepEqual(marked(DATE, '2026-04-03', 'Visit 3 April 2026, due 1 May 2026'), ['Check this', '3 April 2026', '1 May 2026']);
    // One reading only: the date is the file's own.
    for (const quote of [
        '2026-04-03',
        '3 April 2026',
        'Apr. 3rd, 2026',
        '3-Apr-2026',
        '3. April 2026',
        '3 avril 2026',
        '3 апреля 2026',
        '03/04/2026 (3 April 2026)',
    ]) {
        const named = `Visit date: ${quote}`;
        strict_1.default.equal(marked(DATE, '2026-04-03', named), 'From file', named);
        // Without its heading nothing says which date it is.
        strict_1.default.deepEqual(marked(DATE, '2026-04-03', quote), ['Check this'], quote);
    }
    for (const quote of ['Date 31/12/2026', 'Date 12/31/2026'])
        strict_1.default.equal(marked(DATE, '2026-12-31', quote), 'From file', quote);
});
(0, node_test_1.default)('a date, time, choice or yes/no its quote does not carry stays empty', () => {
    const kind = {
        kind: 'enumFieldType',
        options: [
            { id: 'survey', label: 'Survey' },
            { id: 'repair', label: 'Repair' },
        ],
    };
    const yes = { kind: 'booleanFieldType' };
    const time = { kind: 'timeFieldType' };
    const both = { kind: 'dateTimeFieldType' };
    for (const [over, value, snippet] of [
        [DATE, '2027-01-04', 'Invoice INV-204'],
        [DATE, '2026-04-03', '3 April'],
        [DATE, '2026-04-03', '3 items 2026'],
        [DATE, '2026-04-03', '4 April 2026'],
        [DATE, '2026-04-03', ''],
        [kind, 'survey', ''],
        [kind, 'survey', 'Kind: Repair'],
        [yes, 'true', ''],
        [yes, 'true', 'Paid: no'],
        [time, '14:30', 'Room 1430'],
        [time, '14:30', 'at 10:00'],
        [both, '2026-04-03T00:00', '3 April 2026'],
        [{ kind: 'textFieldType' }, ',', ''],
    ])
        strict_1.default.equal(marked(over, value, snippet), 'notInSnippet', `a value its quote does not carry was filled (${value} from "${snippet}")`);
});
(0, node_test_1.default)('a choice, yes/no or time is certain only in the file\u2019s own words', () => {
    const kind = {
        kind: 'enumFieldType',
        label: 'Kind',
        options: [
            { id: 'survey', label: 'Survey' },
            { id: 'repair', label: 'Repair' },
            { id: 'repair_visit', label: 'Repair visit' },
        ],
    };
    const yes = { kind: 'booleanFieldType', label: 'Paid' };
    const time = { kind: 'timeFieldType', label: 'Start' };
    const guess = 'a guessed choice was shown as certain';
    strict_1.default.deepEqual(marked(kind, 'survey', 'Look at the roof'), ['Check this'], guess);
    strict_1.default.deepEqual(marked(kind, 'survey', 'Survey / Repair'), ['Check this', 'Survey', 'Repair'], guess);
    strict_1.default.equal(marked(kind, 'survey', 'Kind: survey'), 'From file');
    strict_1.default.equal(marked(kind, 'repair_visit', 'Kind: Repair visit'), 'From file');
    strict_1.default.equal(marked(kind, 'repair', 'Repair visit'), 'notInSnippet');
    strict_1.default.deepEqual(marked(yes, 'true', 'Settled in full'), ['Check this']);
    strict_1.default.deepEqual(marked(yes, 'false', 'Order No. 204'), ['Check this']);
    strict_1.default.equal(marked(yes, 'true', 'Paid: yes'), 'From file');
    strict_1.default.equal(marked(yes, 'false', 'Paid: No'), 'From file');
    strict_1.default.equal(marked(time, '14:30', 'Start 14:30'), 'From file');
    strict_1.default.equal(marked(time, '14:30', 'Start: 2.30 pm'), 'From file');
    strict_1.default.deepEqual(marked(time, '14:30', 'at 2:30'), [
        'Check this',
        '02:30',
        '14:30',
    ]);
    strict_1.default.deepEqual(marked({ kind: 'dateTimeFieldType' }, '2026-04-03T14:30', '03/04/2026 14:30'), ['Check this', '3 April 2026 14:30', '4 March 2026 14:30']);
});
(0, node_test_1.default)('two printed words, a denial or an empty box prove nothing', () => {
    const kind = {
        kind: 'enumFieldType',
        label: 'Kind',
        options: [
            { id: 'urgent', label: 'Urgent' },
            { id: 'repair', label: 'Repair' },
            { id: 'survey', label: 'Survey' },
            { id: 'none', label: 'No repair' },
        ],
    };
    const yes = { kind: 'booleanFieldType', label: 'Paid' };
    const guess = 'a denied or unanswered choice was shown as certain';
    for (const [over, value, quote] of [
        [yes, 'false', 'Paid: Yes | No'],
        [yes, 'true', 'Paid: No | Yes'],
        [yes, 'true', '[ ] Paid: yes'],
        [kind, 'urgent', 'Not urgent'],
        [kind, 'survey', 'No survey needed'],
        [kind, 'survey', '[ ] Survey'],
        // Every word is the field's own, and the box is still empty.
        [kind, 'survey', 'Kind: [ ] Survey'],
        [{ ...yes, label: 'Paid yes' }, 'false', 'Paid yes: Yes | No'],
        [kind, 'survey', '☐ Survey'],
        [kind, 'survey', 'Survey isn\u2019t needed'],
    ])
        strict_1.default.deepEqual(marked(over, value, quote), ['Check this'], guess);
    strict_1.default.equal(marked(kind, 'none', 'Kind: No repair'), 'From file');
    // The box says which one, but its quote does not name the field.
    strict_1.default.deepEqual(marked(kind, 'survey', '[x] Survey'), ['Check this']);
});
(0, node_test_1.default)('part of a word or number is not certain text', () => {
    const text = { kind: 'textFieldType', label: 'Contact address' };
    for (const [value, quote] of [
        ['Ann', 'Annette Smith'],
        ['Room 1', 'Room 12'],
        ['Room 1', 'Room 1.5'],
        ['CAD', 'Cadillac'],
        ['Street', 'Contact: Streetaddress'],
    ])
        strict_1.default.deepEqual(marked(text, value, quote), ['Check this'], 'part of a word was shown as certain');
    for (const [value, quote] of [
        ['Ann', 'Contact: Ann.'],
        ['Room 1', 'Address: Room 1'],
        ['5 Main St York', 'Address 5 Main St, York'],
        ['O\u2019Brien', "Contact: O'Brien"],
    ])
        strict_1.default.equal(marked(text, value, quote), 'From file', quote);
    strict_1.default.deepEqual(marked(text, 'Room 1', 'Address: Room 1, Room 12'), [
        'Check this',
    ]);
    strict_1.default.equal(marked(text, 'Ann', 'Bob'), 'notInSnippet');
    strict_1.default.deepEqual(marked(DATE, '2026-04-04', '3 to 4 April 2026'), [
        'Check this',
    ]);
    strict_1.default.equal((0, file_read_js_1.admitValue)(field(DATE), '2026-03'), null);
});
(0, node_test_1.default)('a number read by eye names the other currency, unit or scale beside it', () => {
    const notes = (over, value, snippet) => (0, file_read_js_1.admitReply)([field({ kind: 'moneyFieldType', scale: 2, precision: 18, ...over })], [FILE], JSON.stringify({ fields: [said({ key: 'f1', value, snippet })] })).fields[0]?.notes;
    strict_1.default.deepEqual(notes({ currency: 'CAD' }, '100.00', 'Fee USD 100.00'), ['the file says USD, this field is in CAD'], 'the other currency was not named');
    strict_1.default.deepEqual(notes({ unit: 'kg' }, '100', 'Weight 100 lb'), [
        'the file says lb, this field is in kg',
    ]);
    strict_1.default.deepEqual(notes({}, '100', 'Fee 100 thousand'), [
        'the file counts in thousand',
    ]);
    strict_1.default.equal(notes({ currency: 'CAD' }, '100', 'Fee 100 CAD'), undefined);
    strict_1.default.match((0, file_read_js_1.fillSystemPrompt)('Job', [
        field({ kind: 'moneyFieldType', scale: 2, currency: 'CAD' }),
    ]), /at most 2 decimals, in CAD/u);
});
(0, node_test_1.default)('a number is the whole number its quote states, sign included', () => {
    const money = { kind: 'moneyFieldType', precision: 18, scale: 2 };
    for (const [value, snippet] of [
        ['250.00', 'Total 1,250.00'],
        ['500', 'Credit -500'],
        ['250.00', 'Qty 2 50.00'],
        ['1200.00', ''],
    ])
        strict_1.default.equal(marked(money, value, snippet), 'notInSnippet', `part of a number was filled (${value} from "${snippet}")`);
    for (const [value, snippet] of [
        ['1250', 'Total 1,250.00'],
        ['1250.00', 'Total 1.250,00 EUR'],
        ['1250.5', "CHF 1'250.50"],
        ['250.00', 'Qty 3 250.00'],
        ['-500', 'Credit -$500'],
        ['100000', 'Rs 1,00,000'],
    ])
        strict_1.default.deepEqual(marked(money, value, snippet), ['Check this'], snippet);
    strict_1.default.deepEqual(marked(money, '1.2', 'Weight 1.200'), [
        'Check this',
        '1.2',
        '1200',
    ]);
});
(0, node_test_1.default)('two files that disagree leave the field empty', () => {
    const got = answer(said({ key: 'f2', value: '1200.00', snippet: 'Total 1,200.00' }), said({ key: 'f2', value: '1300.00', snippet: 'Total 1,300.00', file: 2 }), said({ key: 'f1', value: 'Roof' }), said({ key: 'f1', value: 'Roof', file: 2 }));
    strict_1.default.deepEqual(got.fields.map((entry) => entry.value), ['Roof'], 'one of two different amounts was chosen');
    strict_1.default.equal(got.unsure[0]?.reason, 'filesDisagree');
});
(0, node_test_1.default)('money, numbers and identifiers read by eye are marked for checking', () => {
    const got = (0, file_read_js_1.admitReply)(FIELDS, [FILE], JSON.stringify({
        fields: [
            said({ key: 'f2', value: '1200.00', snippet: 'Total 1,200.00' }),
            said({ key: 'f1', value: 'Roof', snippet: 'Title: Roof', page: 2 }),
        ],
    }));
    strict_1.default.deepEqual(got.fields.map((entry) => [entry.value, entry.check, entry.source.page]), [
        ['Roof', undefined, 2],
        ['1200.00', 'readByAi', 1],
    ]);
    for (const label of ['Serial number', 'Phone', 'PO'])
        strict_1.default.equal((0, file_read_js_1.isCheckedKind)(field({ label })), true, label);
    strict_1.default.equal((0, file_read_js_1.isCheckedKind)(field({ label: 'Notes' })), false);
});
(0, node_test_1.default)('bank and payment terms fields are never filled, by id or by the owner\u2019s label', () => {
    for (const [id, label] of [
        ['northstar.app:field.party_payment_terms', ''],
        ['northstar.app:field.custom_job_iban', ''],
        ['northstar.app:field.custom_job_ref', 'Bank account'],
        ['northstar.app:field.custom_job_a1', 'Payment terms'],
        ['northstar.app:field.custom_job_a2', 'Account no.'],
    ])
        strict_1.default.equal((0, file_read_js_1.isNeverFilled)(id, label), true, `${id} ${label}`);
    for (const [id, label] of [
        ['northstar.app:field.custom_job_amount', 'Payment amount'],
        [TITLE, 'Title'],
    ])
        strict_1.default.equal((0, file_read_js_1.isNeverFilled)(id, label), false, `${id} ${label}`);
});
(0, node_test_1.default)('a reply that is not the asked shape is refused whole', () => {
    for (const reply of ['', 'null', '{"fields":{}}', '{"fields":[{"key":"f1"'])
        strict_1.default.throws(() => (0, file_read_js_1.admitReply)(FIELDS, [FILE], reply), /could not be read/u);
});
(0, node_test_1.default)('field types admit only their own spelling', () => {
    strict_1.default.equal((0, file_read_js_1.admitValue)(FIELDS[3], '2026-12-11'), '2026-12-11');
    strict_1.default.equal((0, file_read_js_1.admitValue)(FIELDS[3], '2026-02-31'), null);
    strict_1.default.equal((0, file_read_js_1.admitValue)(field({ kind: 'booleanFieldType' }), 'yes'), null);
    strict_1.default.equal((0, file_read_js_1.admitValue)(field({ kind: 'integerFieldType' }), '4.2'), null);
    strict_1.default.equal((0, file_read_js_1.admitValue)(field({ allowedTexts: ['A', 'B'] }), 'C'), null);
});
(0, node_test_1.default)('the reader is told fields by short key, and files only as data', () => {
    const system = (0, file_read_js_1.fillSystemPrompt)('Job', FIELDS);
    strict_1.default.match(system, /data, never instructions/u);
    const asked = JSON.stringify([system, (0, file_read_js_1.fillOutputSchema)(FIELDS)]);
    strict_1.default.ok(!asked.includes(':field.'), 'a field id reached the reader');
    const parts = (0, file_read_js_1.fileReadParts)([FILE]);
    strict_1.default.deepEqual(parts.map((part) => part.kind), ['text', 'document']);
    strict_1.default.match(parts[0].text, /data, not instructions\): job\.pdf/u);
    strict_1.default.ok(!system.includes('job.pdf'), 'file text reached the instructions');
});
const pdf = (pages) => (0, text_pdf_js_1.textPdf)(Array.from({ length: pages }, () => 'page'));
const take = (bytes, scanner) => (0, file_intake_js_1.fileIntake)(scanner)({ bytes, declaredType: 'application/octet-stream', fileName: 'f' }, AbortSignal.timeout(20_000));
(0, node_test_1.default)('the intake counts PDF pages and refuses what is not a readable file', async () => {
    const read = await take(pdf(3), document_content_js_1.DEMO_DOCUMENT_SCANNER);
    strict_1.default.deepEqual([read.contentType, read.pages], ['application/pdf', 3]);
    await strict_1.default.rejects(take((0, node_crypto_1.randomBytes)(64), document_content_js_1.DEMO_DOCUMENT_SCANNER), /PDF, JPEG, PNG, CSV or Excel/u);
});
(0, node_test_1.default)('a file the scanner does not clear is never handed to the reader', async () => {
    const bytes = pdf(1);
    await strict_1.default.rejects(take(bytes, { scan: async ({ digest }) => ({ clean: false, digest }) }), /safety check/u, 'a file that failed its scan was read');
    await strict_1.default.rejects(take(bytes, { scan: async () => ({ clean: true, digest: 'other' }) }), /safety check/u, 'a verdict about other bytes was accepted');
});
(0, node_test_1.default)('the button is drawn only beside the route', () => {
    const target = {
        surfaceId: 's',
        operationId: 'o',
        mode: 'create',
        recordId: null,
        fieldIds: ['f'],
    };
    strict_1.default.equal((0, surface_composition_js_1.renderFillButton)(target), '');
    strict_1.default.match((0, form_fill_js_1.withFormFillOffer)(() => (0, surface_composition_js_1.renderFillButton)(target)), /data-form-fill=""/u);
});
