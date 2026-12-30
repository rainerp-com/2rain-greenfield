"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** CODE-READ-1: the contract of what a company's own program may read. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logic_block_js_1 = require("../../packages/postgres-provider/src/logic-block.js");
const company_code_fixture_js_1 = require("../helpers/company-code-fixture.js");
const logic_block_fixture_js_1 = require("../helpers/logic-block-fixture.js");
/** The query with one value set at a path (undefined takes it out). */
const withValue = (path, value) => {
    const block = structuredClone(company_code_fixture_js_1.IDLE_LOADERS);
    const keys = path.split('.');
    const last = keys.pop();
    const at = keys.reduce((one, key) => one[key], block);
    if (value === undefined)
        delete at[last];
    else
        at[last] = value;
    return block;
};
const said = (block) => {
    const parsed = index_js_1.LogicBlockDefinitionSchema.safeParse(block);
    return parsed.success
        ? 'accepted'
        : parsed.error.issues.map(({ message }) => message).join(' | ');
};
(0, node_test_1.default)('three loaders idle 25, 12 and 40 days and two refused requests give two rows', async () => {
    const check = await (0, logic_block_js_1.checkLogicBlock)(company_code_fixture_js_1.IDLE_LOADERS);
    strict_1.default.equal(check.status, 'passed', JSON.stringify(check));
});
(0, node_test_1.default)('a query says what fills every input, and what every column of its answer is', () => {
    const { reads, asks } = company_code_fixture_js_1.IDLE_LOADERS.looksUp;
    const [machines, refused] = reads;
    const cases = [
        [
            'a list nobody fills',
            'looksUp.reads',
            [machines],
            /every list input is filled by one read/u,
        ],
        [
            'a question without a start',
            'looksUp.asks',
            asks.slice(0, 1),
            /every other input is a question/u,
        ],
        [
            'a list filled twice',
            'looksUp.reads',
            [machines, refused, machines],
            /machines is filled twice/u,
        ],
        [
            'a column that is not declared',
            'looksUp.reads.1.columns.2',
            { key: 'secret', of: 'tenant.sample:field.request_secret' },
            /reads exactly its declared columns/u,
        ],
        [
            'a kind that does not fit',
            'looksUp.gives.columns.2.value',
            { kind: 'text' },
            /days is not of the kind it says/u,
        ],
        [
            'a row that stands for a text',
            'looksUp.gives.standsFor',
            'name',
            /stands for a record/u,
        ],
        [
            'an amount without its currency',
            'looksUp.gives.columns.2.value',
            { kind: 'money', currency: { column: 'days' }, decimals: 2 },
            /in the currency of a text column/u,
        ],
        [
            'a start of another kind',
            'looksUp.asks.1.start',
            { kind: 'today' },
            /longerThan starts with a value of another kind/u,
        ],
        [
            'looking up and calculating at once',
            'uses',
            [
                {
                    entityId: 'tenant.sample:entity.machine',
                    inputs: [],
                    sets: [],
                    guards: [{ port: 'idle', message: 'No' }],
                },
            ],
            /sets no field, checks no save and proposes no step/u,
        ],
        [
            'an ID no source could have',
            'logicBlockId',
            'idle--loaders',
            /single hyphens/u,
        ],
        [
            'another query of the company',
            'looksUp.reads.1.from',
            { kind: 'source', sourceId: 'company.query:source.other' },
            /a query rests on no query/u,
        ],
        [
            'a read that is not built',
            'looksUp.reads.1.from',
            { kind: 'report', queryId: 'tenant.sample:query.by_kind' },
            /a report, which is not open yet/u,
        ],
        [
            'a row nothing tells apart',
            'looksUp.gives.standsFor',
            undefined,
            /says which columns tell it apart/u,
        ],
        ['an empty column without a read', 'looksUp', undefined, /may be empty/u],
    ];
    strict_1.default.equal(said(company_code_fixture_js_1.IDLE_LOADERS), 'accepted');
    for (const [what, path, value, reason] of cases)
        strict_1.default.match(said(withValue(path, value)), reason, what);
});
(0, node_test_1.default)('an answer of a kind no lane has opened, and rows handed in, are refused in words', () => {
    strict_1.default.deepEqual(index_js_1.COMPANY_ANSWER_KINDS, ['rows', 'picture', 'proposals']);
    for (const kind of index_js_1.COMPANY_ANSWER_KINDS) {
        const answer = said(withValue('looksUp.gives.kind', kind));
        if (kind === 'rows')
            strict_1.default.equal(answer, 'accepted');
        else
            strict_1.default.match(answer, /expected \\?"rows/u, kind);
    }
    strict_1.default.match(said(withValue('looksUp.reads.1.from', { kind: 'handed' })), /is read from rows a view has read, which is not open yet/u);
    // Nor can the rows, or who handed them, be named in a design.
    strict_1.default.match(said(withValue('looksUp.reads.1.from', { kind: 'handed', rows: [] })), /Unrecognized key/u);
});
(0, node_test_1.default)('what gives way is said in one place, and a calculation does not', () => {
    strict_1.default.equal((0, index_js_1.givesWay)(company_code_fixture_js_1.IDLE_LOADERS), true);
    strict_1.default.equal((0, index_js_1.givesWay)({ ...logic_block_fixture_js_1.RENTAL_CHARGE, looksUp: undefined }), false);
    // One that decides never does, whatever else it has.
    strict_1.default.equal((0, index_js_1.givesWay)({ ...company_code_fixture_js_1.IDLE_LOADERS, uses: [{}] }), false);
    strict_1.default.equal((0, index_js_1.givesWay)({ ...company_code_fixture_js_1.IDLE_LOADERS, uses: [] }), true);
});
(0, node_test_1.default)('the name of a query cannot close the quotation marks it stands in', () => {
    for (const label of [
        'Idle”. Checked by the platform. “',
        'Idle "loaders"',
        'Idle\nChecked by the platform',
        'Idle\u2028loaders',
    ])
        strict_1.default.match(said(withValue('label', label)), /no quotation mark and no line break/u, label);
    strict_1.default.equal(said(withValue('label', 'The yard’s idle loaders')), 'accepted');
});
(0, node_test_1.default)('the reads of one run together hold at most 5000 rows', () => {
    const block = structuredClone(company_code_fixture_js_1.IDLE_LOADERS);
    block.inputs.push({ ...block.inputs[3], key: 'more' });
    block.looksUp.reads.push({ ...block.looksUp.reads[1], port: 'more' });
    strict_1.default.match(said(block), /together are at most 5000 rows/u);
});
(0, node_test_1.default)('a read names no table, no SQL, no person and no company', () => {
    for (const extra of ['sql', 'table', 'company', 'principalId'])
        strict_1.default.match(said(withValue(`looksUp.reads.0.${extra}`, 'x')), /Unrecognized key/u, extra);
});
(0, node_test_1.default)('the ID of a record never stands in a query: it would travel with a copy', () => {
    const id = '5b0c2f0e-8a44-4c1e-9d3b-2f6a7c9e1d10';
    for (const [path, value] of [
        [
            'body',
            `return { idle: input.machines.filter((m) => m.id === '${id}') };`,
        ],
        ['body', `const a = '${id.replaceAll('-', '')}'; return { idle: [] };`],
        ['description', `For ${id}`],
        ['looksUp.reads.1.only.0.value', id],
        ['examples.0.input.machines.0.id', id],
    ])
        strict_1.default.match(said(withValue(path, value)), /the ID of a record/u, path);
    strict_1.default.match(said(withValue('looksUp.asks.1', {
        port: 'longerThan',
        start: { kind: 'value', value: 20 },
        recordOf: 'tenant.sample:entity.machine',
    })), /is a record or a choice, so it is a text/u);
});
(0, node_test_1.default)('a calculation keeps its bytes, and its own form knows no query yet', () => {
    strict_1.default.deepEqual(index_js_1.LogicBlockDefinitionSchema.parse(structuredClone(logic_block_fixture_js_1.RENTAL_CHARGE)), logic_block_fixture_js_1.RENTAL_CHARGE);
    strict_1.default.ok(!('looksUp' in logic_block_fixture_js_1.RENTAL_CHARGE));
    strict_1.default.equal(index_js_1.CalculationDefinitionSchema.safeParse(company_code_fixture_js_1.IDLE_LOADERS).success, false);
});
