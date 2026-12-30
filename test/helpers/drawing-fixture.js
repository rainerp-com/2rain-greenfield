"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.yardBlockSource = exports.yardBlock = exports.YARD_ROWS = exports.YARD_BODY = exports.YARD = void 0;
/** CODE-SCREEN-1: a yard drawn as a plan, on a record type a company invented.
 * Nothing in the platform's code names machines, bays or this drawing. */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const NS = 'tenant.yard';
exports.YARD = Object.freeze({
    list: `${NS}:surface.machine_list`,
    name: `${NS}:list_column.name`,
    state: `${NS}:list_column.state`,
    price: `${NS}:list_column.price`,
    back: `${NS}:list_column.back`,
});
exports.YARD_BODY = [
    "const colour: { [state: string]: string } = { Free: '#1a7f37', 'On hire': '#0969da', 'In repair': '#bf3989' };",
    'const places: PictureNode[] = input.rows.map((row, at) => {',
    '  const late = row.back !== null && row.back < input.today;',
    "  const price = row.priceHidden ? 'price not shown' : row.price === null ? 'no price' : (row.price / 100).toFixed(2);",
    '  const x = (at % 4) * 25, y = Math.floor(at / 4) * 25;',
    '  return {',
    "    tag: 'g', record: row.record, class: 'place',",
    '    children: [',
    "      { tag: 'rect', attributes: { x: String(x), y: String(y), width: '22', height: '22', rx: '2' }, style: { fill: colour[row.state ?? ''] ?? '#6e7781' } },",
    "      { tag: 'text', attributes: { x: String(x + 1), y: String(y + 8) }, children: [row.name ?? 'No name'] },",
    "      { tag: 'text', attributes: { x: String(x + 1), y: String(y + 13) }, children: [`${row.state ?? 'no state'}${late ? ', late' : ''}`] },",
    "      { tag: 'text', attributes: { x: String(x + 1), y: String(y + 18) }, children: [price] },",
    '    ],',
    '  };',
    '});',
    'const high = Math.max(1, Math.ceil(input.rows.length / 4)) * 25;',
    'return { yard: { children: [',
    "  { tag: 'svg', class: 'yard', attributes: { viewBox: `0 0 100 ${String(high)}`, role: 'group', 'aria-label': 'The yard' }, children: places },",
    "], rules: [{ class: 'yard', style: { 'font-size': '3px', fill: 'white' } }, { class: 'place', when: 'hover', style: { opacity: '0.8' } }] } };",
].join('\n');
const row = (record, name, state, back = null) => ({ record, name, state, price: 12050, priceHidden: false, back });
exports.YARD_ROWS = [
    row('m-1', 'Loader 1', 'Free'),
    row('m-2', 'Loader 2', 'Free'),
    row('m-3', 'Crane 3', 'On hire', '2027-03-09'),
    row('m-4', 'Mixer 4', 'In repair'),
];
const yardBlock = (over = {}) => index_js_1.LogicBlockDefinitionSchema.parse((0, exports.yardBlockSource)(over));
exports.yardBlock = yardBlock;
const yardBlockSource = (over = {}) => ({
    logicBlockId: 'yard-plan',
    label: 'Yard plan',
    description: 'Draws every machine as a place in the yard, coloured by where it stands.',
    inputs: [
        {
            key: 'rows',
            label: 'Machines',
            type: 'rows',
            columns: [
                { key: 'record', label: 'Machine', type: 'text' },
                { key: 'name', label: 'Name', type: 'text', optional: true },
                { key: 'state', label: 'State', type: 'text', optional: true },
                { key: 'price', label: 'Day price', type: 'integer', optional: true },
                { key: 'priceHidden', label: 'Price not shown', type: 'boolean' },
                { key: 'back', label: 'Back on', type: 'date', optional: true },
            ],
        },
        { key: 'today', label: 'Today', type: 'date' },
    ],
    outputs: [{ key: 'yard', label: 'The yard', type: 'picture' }],
    body: exports.YARD_BODY,
    draws: {
        surfaceId: exports.YARD.list,
        rows: 'rows',
        columns: [
            { port: 'name', columnId: exports.YARD.name },
            { port: 'state', columnId: exports.YARD.state },
            {
                port: 'price',
                columnId: exports.YARD.price,
                decimals: 2,
                hidden: 'priceHidden',
            },
            { port: 'back', columnId: exports.YARD.back },
        ],
        today: 'today',
        height: { narrow: 'medium', wide: 'large' },
    },
    examples: [
        {
            label: 'Four machines',
            input: { rows: exports.YARD_ROWS, today: '2027-03-10' },
            output: {
                yard: {
                    links: ['m-1', 'm-2', 'm-3', 'm-4'],
                    texts: ['Loader 1', 'Free', '120.50', 'On hire, late', 'In repair'],
                },
            },
        },
        {
            label: 'One without a state, its price not shown',
            input: {
                rows: [
                    {
                        record: 'm-5',
                        name: 'Roller 5',
                        state: null,
                        price: null,
                        priceHidden: true,
                        back: null,
                    },
                ],
                today: '2027-03-10',
            },
            output: {
                yard: { links: ['m-5'], texts: ['no state', 'price not shown'] },
            },
        },
    ],
    ...over,
});
exports.yardBlockSource = yardBlockSource;
