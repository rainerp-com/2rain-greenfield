"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CODE-SCREEN-1: the frame a drawing stands in, and what is handed to its
 * program: who may ask for it, in which order it is worked out, and what a
 * person reads where a value is kept from them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const drawings_js_1 = require("../../apps/web/src/drawings.js");
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const drawing_run_js_1 = require("../../packages/postgres-provider/src/drawing-run.js");
const logic_block_js_1 = require("../../packages/postgres-provider/src/logic-block.js");
const logic_block_verification_js_1 = require("../../packages/postgres-provider/src/logic-block-verification.js");
const drawing_fixture_js_1 = require("../helpers/drawing-fixture.js");
const column = (columnId, field, more = {}) => ({
    columnId,
    label: field,
    field,
    orderKey: 1,
    priority: 1,
    role: 'value',
    sortable: true,
    ...more,
});
const LIST = {
    columns: [
        column(drawing_fixture_js_1.YARD.name, 'f:name', { role: 'title' }),
        column(drawing_fixture_js_1.YARD.state, 'f:state'),
        column(drawing_fixture_js_1.YARD.price, 'f:price'),
        column(drawing_fixture_js_1.YARD.back, 'f:back'),
    ],
    views: [],
    filters: [],
};
const drawing = {
    programId: 'yard-plan',
    label: 'Yard plan',
    digest: 'd1',
    height: { narrow: 'medium', wide: 'large' },
    columns: [
        { columnId: drawing_fixture_js_1.YARD.name, label: 'Name', canBeHidden: false },
        { columnId: drawing_fixture_js_1.YARD.state, label: 'State', canBeHidden: false },
        { columnId: drawing_fixture_js_1.YARD.price, label: 'Day price', canBeHidden: true },
        { columnId: drawing_fixture_js_1.YARD.back, label: 'Back on', canBeHidden: false },
    ],
    changedOn: '2027-03-09',
};
const record = (recordId, values, more = {}) => ({
    recordId,
    archived: false,
    values: {
        'f:name': 'Loader',
        'f:state': 'Free',
        'f:price': '120.5000',
        'f:back': null,
        ...values,
    },
    ...more,
});
const rowsFor = (records, shown = LIST) => (0, drawings_js_1.drawnRows)({
    drawing,
    whole: LIST,
    shown: shown,
    records: records,
    withoutLabels: new Set(),
    present: (_record, _field, value) => String(value),
});
const without = (columnId) => ({
    ...LIST,
    columns: LIST.columns.filter((one) => one.columnId !== columnId),
});
const TODAY = '2027-03-10';
const passed = async () => {
    const block = (0, drawing_fixture_js_1.yardBlock)();
    return (0, logic_block_verification_js_1.withCompiledLogicBlock)(block, (await (0, logic_block_js_1.checkLogicBlock)(block)));
};
(0, node_test_1.default)('only our own page, putting the drawing into its frame, is answered with one', () => {
    const ours = { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' };
    strict_1.default.equal((0, drawings_js_1.asksFromOurFrame)('GET', ours), true);
    for (const [method, headers] of [
        ['POST', ours],
        ['GET', {}],
        ['GET', { ...ours, 'sec-fetch-site': 'cross-site' }],
        ['GET', { ...ours, 'sec-fetch-site': 'same-site' }],
        ['GET', { ...ours, 'sec-fetch-site': 'none' }],
        ['GET', { ...ours, 'sec-fetch-dest': 'document' }],
        ['GET', { 'sec-fetch-dest': 'iframe' }],
    ])
        strict_1.default.equal((0, drawings_js_1.asksFromOurFrame)(method, headers), false, 'a drawing for somebody else than our own page');
});
(0, node_test_1.default)('a link to a record that is not the person’s own is told as not shown, never as a name', () => {
    // Exactly what the reader gives for it (READ-SCOPE-1), and for no link.
    const list = {
        ...LIST,
        columns: [
            column(drawing_fixture_js_1.YARD.name, 'f:name', { role: 'title' }),
            column(drawing_fixture_js_1.YARD.price, 'f:customer', {
                relation: 'f:customer',
                reference: { query: { targetId: 'q:customers' }, field: 'f:named' },
            }),
        ],
    };
    const cellsOf = (label, canBeHidden) => {
        const columns = [
            { columnId: drawing_fixture_js_1.YARD.price, label: 'Customer', canBeHidden },
        ];
        const rows = (0, drawings_js_1.drawnRows)({
            drawing: { ...drawing, columns },
            whole: list,
            shown: list,
            records: [
                record('j-1', { 'f:customer': null }, { relationLabels: { 'f:customer': { label, recordId: null } } }),
            ],
            withoutLabels: new Set(),
            present: (_record, _field, value) => String(value),
        });
        return typeof rows === 'string' ? rows : rows[0].cells[drawing_fixture_js_1.YARD.price];
    };
    strict_1.default.deepEqual(cellsOf(role_reads_js_1.NOT_VISIBLE_TO_YOU, true), { hidden: true }, 'a link kept from the person was handed on as a name');
    strict_1.default.equal(cellsOf(role_reads_js_1.NOT_VISIBLE_TO_YOU, false), 'notShown', 'drawn without a link it needs');
    strict_1.default.notDeepEqual(cellsOf(null, true), { hidden: true });
    strict_1.default.notEqual(cellsOf(null, false), 'notShown');
});
(0, node_test_1.default)('a row of an engine opens the record it stands for, and none that is kept from the person', () => {
    const source = {
        standsFor: { columnId: 'c:kiln' },
        columns: [
            {
                columnId: 'c:kiln',
                label: 'Kiln',
                value: {
                    kind: 'record',
                    typeIds: ['t:kiln'],
                    title: { columnId: 'c:name' },
                },
            },
            { columnId: 'c:name', label: 'Name', value: { kind: 'text' } },
        ],
    };
    const row = { 'c:kiln': 't:kiln k-7', 'c:name': 'Tall kiln' };
    strict_1.default.deepEqual((0, drawings_js_1.recordOfSourceRow)(source, row), {
        typeId: 't:kiln',
        recordId: 'k-7',
    });
    for (const kept of [
        { ...row, 'c:name': null },
        { ...row, 'c:kiln': null },
        { 'c:kiln': 't:kiln k-7' },
        {},
    ])
        strict_1.default.equal((0, drawings_js_1.recordOfSourceRow)(source, kept), null);
    strict_1.default.equal((0, drawings_js_1.recordOfSourceRow)({ columns: source.columns }, row), null);
    // The shape stays, and nothing says which record it was.
    const { html } = (0, drawings_js_1.drawnFrame)({ ...request(null), handed: handed([record('m-1', {})]), href: () => null }, {
        children: [{ tag: 'div', record: 'm-1', children: ['A kiln'] }],
    });
    strict_1.default.match(html, /A kiln/u);
    strict_1.default.doesNotMatch(html, /<a [^>]*>|m-1/u);
});
(0, node_test_1.default)('a drawing of a column the list has no more is told as one that does not fit', () => {
    const rows = (0, drawings_js_1.drawnRows)({
        drawing,
        whole: without(drawing_fixture_js_1.YARD.state),
        shown: without(drawing_fixture_js_1.YARD.state),
        records: [record('m-1', {})],
        withoutLabels: new Set(),
        present: (_record, _field, value) => String(value),
    });
    strict_1.default.equal(rows, 'misfit');
});
(0, node_test_1.default)('a value kept from the person is told apart from an empty one, or the drawing is not made', async () => {
    const block = await passed();
    const input = (rows) => {
        strict_1.default.notEqual(rows, 'notShown');
        return (0, drawing_run_js_1.drawingInput)(block, { rows: rows, today: TODAY }).rows;
    };
    const plain = { record: 'm-1', name: 'Loader', state: 'Free', back: null };
    strict_1.default.deepEqual(input(rowsFor([record('m-1', {})])), [
        { ...plain, price: 12050, priceHidden: false },
    ]);
    strict_1.default.deepEqual(input(rowsFor([record('m-1', { 'f:price': null })])), [
        { ...plain, price: null, priceHidden: false },
    ]);
    const hidden = [{ ...plain, price: null, priceHidden: true }];
    // For the whole list, and in one record alone.
    strict_1.default.deepEqual(input(rowsFor([record('m-1', { 'f:price': null })], without(drawing_fixture_js_1.YARD.price))), hidden);
    strict_1.default.deepEqual(input(rowsFor([
        record('m-1', { 'f:price': null }, { withheldFieldIds: ['f:price'] }),
    ])), hidden, 'a value kept from the person was handed on as empty');
    // The state is needed: without it there is no drawing, only the table.
    strict_1.default.equal(rowsFor([record('m-1', {})], without(drawing_fixture_js_1.YARD.state)), 'notShown', 'drawn without what it needs');
    strict_1.default.equal(rowsFor([record('m-1', {}, { withheldFieldIds: ['f:state'] })]), 'notShown');
    // And where one still came through, the program does not run on it.
    strict_1.default.equal((0, drawing_run_js_1.drawingInput)(block, {
        rows: [
            { recordId: 'm-1', name: '', cells: { [drawing_fixture_js_1.YARD.name]: { hidden: true } } },
        ],
        today: TODAY,
    }), null);
});
const request = (handed) => ({
    handed,
    line: 'The line.',
    title: 'Yard plan',
    addresses: (0, drawings_js_1.drawingAddresses)(new URLSearchParams({ surface: 's' }), drawing),
    href: (id) => `/?record=${id}`,
});
const handed = (records) => ({
    drawing,
    today: TODAY,
    rows: rowsFor(records),
});
const url = new URL('http://x.local/?surface=s&drawing=frame&program=d1');
(0, node_test_1.default)('a place first, then the reading, then the program with nothing open, and the place is given back', async () => {
    const steps = [];
    let open = 0;
    const answer = await (0, drawings_js_1.answerFrame)({
        draw: () => {
            strict_1.default.equal(open, 0, 'the program ran while the reading was open');
            steps.push('draw');
            return Promise.resolve({
                outcome: 'drawn',
                picture: { children: [{ tag: 'p', record: 'm-1', children: ['L'] }] },
            });
        },
    }, {
        place: () => {
            strict_1.default.equal(open, 0, 'a reading was open while it waited');
            steps.push('place');
            return Promise.resolve(() => steps.push('left'));
        },
        read: async () => {
            open += 1;
            steps.push('read');
            await Promise.resolve();
            open -= 1;
            return request(handed([record('m-1', {})]));
        },
        url,
    });
    strict_1.default.deepEqual(steps, ['place', 'read', 'draw', 'left']);
    strict_1.default.match(answer.html, /<div id="drawing"><a class="on" href="\/\?record=m-1" target="_top" title="Loader" aria-label="Loader"><p>L<\/p><\/a><\/div>/u);
    // The frame may run nothing, load nothing and send nothing.
    strict_1.default.match(answer.policy, /^default-src 'none'; style-src 'sha256-[^']+'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-top-navigation-by-user-activation$/u, 'the frame may do more than show');
    // The platform's line stands above and below it.
    strict_1.default.equal(answer.html.split('<p>The line.</p>').length, 3);
});
(0, node_test_1.default)('what cannot be drawn says why, with the rows as a table where they were read', async () => {
    const say = (outcome, read = () => Promise.resolve(request(handed([record('m-1', { 'f:name': '<b>L' })]))), place = () => Promise.resolve(() => undefined)) => (0, drawings_js_1.answerFrame)({ draw: () => Promise.resolve(outcome) }, { place, read, url }).then(({ html }) => html);
    const slow = await say({ outcome: 'refused', reason: 'tooLong' });
    strict_1.default.match(slow, /took longer than allowed/u);
    strict_1.default.match(slow, /href="\/\?surface=s&amp;drawing=table" target="_top"/u);
    strict_1.default.match(slow, /<td><a href="\/\?record=m-1" target="_top">&lt;b&gt;L/u);
    const empty = await say({ outcome: 'refused', reason: 'wrong' }, () => Promise.resolve(request(handed([]))));
    strict_1.default.match(empty, /nothing you can see in this view/u);
    strict_1.default.doesNotMatch(empty, /<table>/u);
    const never = () => Promise.reject(new Error('read without a place'));
    strict_1.default.match(await say({ outcome: 'refused', reason: 'wrong' }, never, () => Promise.resolve(null)), /Try again in a moment/u);
    strict_1.default.match(await say({ outcome: 'refused', reason: 'wrong' }, () => Promise.resolve(undefined)), /cannot be read right now/u);
    strict_1.default.match(await say({ outcome: 'refused', reason: 'wrong' }, () => Promise.resolve({ ...request(null), refused: 'tooManyRows' })), /more than 500 records/u);
});
(0, node_test_1.default)('a program that gives what no drawing holds, or not what was read, shows nothing of it', async () => {
    const block = await passed();
    const rows = rowsFor([record('m-1', {})]);
    strict_1.default.equal((await (0, drawing_run_js_1.runDrawing)(block, { rows, today: TODAY })).outcome, 'drawn');
    const gives = (output) => (0, drawing_run_js_1.runDrawing)(block, { rows, today: TODAY }, {
        execute: () => Promise.resolve({ kind: 'done', output: JSON.stringify(output) }),
    });
    for (const yard of [
        { children: [{ tag: 'script' }] },
        { children: [{ tag: 'p', attributes: { onclick: 'x' } }] },
        '<p>',
    ])
        strict_1.default.deepEqual(await gives({ yard }), { outcome: 'refused', reason: 'wrong' }, 'a picture outside the lists was shown');
    // A picture, and more of it than one may be: that is said as it is.
    for (const yard of [
        { children: Array.from({ length: 5_001 }, () => 'x') },
        { children: ['x'.repeat(300 * 1024)] },
    ]) {
        const large = `function compute(){return {yard:${yard.children.length > 1 ? "{children:Array.from({length:5001},()=>'x')}" : "{children:['x'.repeat(300*1024)]}"}}}`;
        strict_1.default.deepEqual(await (0, drawing_run_js_1.runDrawing)({ ...block, compiled: { executable: large } }, { rows, today: TODAY }), { outcome: 'refused', reason: 'tooMuch' });
    }
    strict_1.default.deepEqual(await (0, drawing_run_js_1.runDrawing)({
        ...block,
        compiled: { executable: 'function compute(){while(true){}}' },
    }, { rows, today: TODAY }), { outcome: 'refused', reason: 'tooLong' });
    // An older design without its program draws nothing.
    const bare = { ...block, compiled: undefined };
    strict_1.default.deepEqual(await (0, drawing_run_js_1.runDrawing)(bare, { rows, today: TODAY }), {
        outcome: 'refused',
        reason: 'failed',
    });
});
