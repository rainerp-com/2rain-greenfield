"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** CODE-READ-1: a company's own query, declared, read beforehand, run, checked. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const company_query_run_js_1 = require("../../packages/postgres-provider/src/company-query-run.js");
const company_query_source_js_1 = require("../../packages/postgres-provider/src/company-query-source.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const logic_block_runtime_js_1 = require("../../packages/postgres-provider/src/logic-block-runtime.js");
const company_code_fixture_js_1 = require("../helpers/company-code-fixture.js");
/** As every block reads the catalogue. */
const sourcesOf = (design) => {
    const { sources, problems } = (0, index_js_1.engineCatalogue)(design);
    strict_1.default.deepEqual(problems, []);
    return [...sources.values()];
};
const COMPANY = '10000000-0000-4000-8000-000000000001';
const IDS = [1, 2, 3].map((n) => `20000000-0000-4000-8000-00000000000${String(n)}`);
const compiled = (body = company_code_fixture_js_1.IDLE_LOADERS.body) => ({
    ...company_code_fixture_js_1.IDLE_LOADERS,
    body,
    compiled: (0, logic_block_compile_js_1.compileLogicBlock)({ ...company_code_fixture_js_1.IDLE_LOADERS, body }),
});
const IDLE = compiled();
const planned = (block) => (0, index_js_1.companyQueries)((0, company_code_fixture_js_1.idleDesign)([block])).of(block.logicBlockId);
const machine = (at, name, back) => ({
    itself: { recordId: IDS[at], title: name },
    values: { name, sort: 'loader', back },
    links: {},
});
const refusal = (day) => ({
    itself: { recordId: '30000000-0000-4000-8000-000000000001', title: 'R' },
    values: { sort: 'loader', day },
    links: {},
});
const MACHINES = [
    machine(0, 'Loader A', '2026-06-05'),
    machine(1, 'Loader B', '2026-06-18'),
    machine(2, 'Loader C', '2026-05-21'),
];
const REFUSED = [refusal('2026-06-10'), refusal('2026-06-20')];
const door = (machines = MACHINES, more = {}) => ({
    tenant: 'customer-a',
    person: 'person-a',
    mayAsk: () => Promise.resolve(null),
    read: () => Promise.resolve({
        kind: 'read',
        asAt: '2026-06-30T10:42:00.000Z',
        day: '2026-06-30',
        onlyOwn: false,
        reads: [machines, REFUSED],
    }),
    ...more,
});
const ask = (block, through = door(), answers = {}) => (0, company_query_run_js_1.answerCompanyQuery)({ plan: planned(block), company: COMPANY, answers }, { door: through, remaining: () => 10_000 });
const told = (answer) => answer.outcome === 'done'
    ? answer.rows.map(({ titles, values }) => [titles.machine, values.days])
    : answer.reason;
(0, node_test_1.default)('three loaders idle 25, 12 and 40 days give two rows; who may not see one shop gets one, and nothing says there was another', async () => {
    const whole = await ask(IDLE);
    strict_1.default.deepEqual(told(whole), [
        ['Loader C', '40'],
        ['Loader A', '25'],
    ]);
    const part = await ask(IDLE, door(MACHINES.slice(0, 2)));
    strict_1.default.deepEqual(told(part), [['Loader A', '25']]);
    strict_1.default.ok(whole.outcome === 'done' && part.outcome === 'done');
    // The two answers differ in their rows alone.
    strict_1.default.deepEqual({ ...part, rows: [] }, { ...whole, rows: [] });
    strict_1.default.equal(part.complete, true);
    strict_1.default.equal(part.about.asAt, '2026-06-30T10:42:00.000Z');
    strict_1.default.match(part.about.digest, /^[0-9a-f]{64}$/u);
});
(0, node_test_1.default)('the reader fills in a question; without an answer it starts as designed', async () => {
    strict_1.default.deepEqual(told(await ask(IDLE, door(), { longerThan: 30 })), [
        ['Loader C', '40'],
    ]);
    strict_1.default.equal(told(await ask(IDLE, door(), { longerThan: null })), 'question');
    // The day is the company's, and nobody can hand in another.
    strict_1.default.equal((await ask(IDLE, door(), { today: '2030-01-01' })).outcome, 'done');
    strict_1.default.deepEqual(told(await ask(IDLE, door(), { today: '2030-01-01' })), told(await ask(IDLE)));
});
(0, node_test_1.default)('what is not shown stops the query before the program runs', async () => {
    let runs = 0;
    const answer = await (0, company_query_run_js_1.answerCompanyQuery)({ plan: planned(IDLE), company: COMPANY }, {
        door: door(MACHINES, {
            read: () => Promise.resolve({ kind: 'refused', reason: 'notShown' }),
        }),
        remaining: () => 10_000,
        execute: () => {
            runs += 1;
            return Promise.resolve({ kind: 'execution-failed' });
        },
    });
    strict_1.default.equal(runs, 0, 'the program ran on what is not shown');
    strict_1.default.deepEqual(answer, {
        outcome: 'refused',
        reason: 'notShown',
        words: 'This rests on something that is not shown to you.',
    });
});
(0, node_test_1.default)('nobody but a person who asks is answered, and nothing is read for them', async () => {
    let reads = 0;
    const answer = await ask(IDLE, door(MACHINES, {
        mayAsk: () => Promise.resolve('notAPerson'),
        read: () => {
            reads += 1;
            return Promise.reject(new Error('read'));
        },
    }));
    strict_1.default.deepEqual([told(answer), reads], ['notAPerson', 0]);
});
(0, node_test_1.default)('no read is open while the program runs, and who waits for a place holds none', async () => {
    let open = 0;
    let most = 0;
    let during = 0;
    const slots = new logic_block_runtime_js_1.LogicBlockEvaluationSlots({
        perTenant: 1,
        process: 1,
        waiting: 4,
        waitMs: 5_000,
    });
    const through = (person) => door(MACHINES, {
        person,
        read: async (...given) => {
            open += 1;
            most = Math.max(most, open);
            await new Promise((resolve) => setTimeout(resolve, 5));
            const answer = await door().read(...given);
            open -= 1;
            return answer;
        },
    });
    const answers = await Promise.all(['a', 'b', 'c', 'd'].map((person) => (0, company_query_run_js_1.answerCompanyQuery)({ plan: planned(IDLE), company: COMPANY }, {
        door: through(person),
        remaining: () => 10_000,
        slots,
        execute: (...given) => {
            during = Math.max(during, open);
            return (0, logic_block_runtime_js_1.runLogicBlockIsolate)(...given);
        },
    })));
    strict_1.default.deepEqual(answers.map(({ outcome }) => outcome), ['done', 'done', 'done', 'done']);
    strict_1.default.equal(during, 0, 'a program ran while a read was open');
    strict_1.default.equal(most, 1, 'who waited for a place held a read open');
});
(0, node_test_1.default)('a record nobody handed in, a row twice, and too many rows are refused whole', async () => {
    const row = (id) => `{ machine: ${id}, name: 'Loader', days: 1, missed: 1 }`;
    const cases = [
        [
            'a record made up',
            `return { idle: [${row("['40000000', '0000', '4000', '8000', '000000000009'].join('-')")}] };`,
            'wrongAnswer',
        ],
        [
            'a record of another kind',
            `return { idle: [${row("input.refused.length ? '30000000' + '-0000-4000-8000-' + '000000000001' : ''")}] };`,
            'wrongAnswer',
        ],
        [
            'the same record twice',
            `return { idle: [${row('input.machines[0]!.id')}, ${row('input.machines[0]!.id')}] };`,
            'twice',
        ],
        [
            'more rows than one answer holds',
            `return { idle: Array.from({ length: 501 }, () => (${row('input.machines[0]!.id')})) };`,
            'tooMuch',
        ],
        [
            'more text than one answer holds',
            `return { idle: Array.from({ length: 400 }, () => ({ ...${row('input.machines[0]!.id')}, name: 'x'.repeat(1000) })) };`,
            'tooMuch',
        ],
        ['a program that never ends', 'for (;;) {}', 'tooLong'],
        [
            'a program that fills the memory',
            "const all: string[] = []; for (;;) all.push('y'.repeat(100000) + String(all.length));",
            'failed',
        ],
        [
            'a program that fails',
            "throw new Error('Hartwell Rentals owes 8,400.00');",
            'failed',
        ],
    ];
    const answers = [];
    for (const [what, body, reason] of cases) {
        const answer = await ask(compiled(body));
        answers.push(answer);
        strict_1.default.equal(told(answer), reason, what);
    }
    // The program's own words never leave it.
    strict_1.default.doesNotMatch(JSON.stringify(answers), /Hartwell|8,400/u);
});
(0, node_test_1.default)('more rows than the read may hold is a refusal, never a part', async () => {
    const many = Array.from({ length: 2_001 }, () => MACHINES[0]);
    const answer = await ask(IDLE, door(many));
    strict_1.default.equal(told(answer), 'tooManyRows');
    strict_1.default.ok(answer.outcome === 'refused');
    strict_1.default.doesNotMatch(answer.words, /2,?001|more than 1/u);
});
(0, node_test_1.default)('an empty value the program does not expect stops it; one it expects is null', async () => {
    const nameless = [
        { ...MACHINES[0], values: { ...MACHINES[0].values, sort: null } },
    ];
    strict_1.default.equal(told(await ask(IDLE, door(nameless))), 'emptyValue');
    strict_1.default.deepEqual(told(await ask(IDLE, door([machine(0, 'New', null)]))), []);
});
(0, node_test_1.default)('a line break in a stored name is taken out, not a reason to refuse the list', async () => {
    const answer = await ask(IDLE, door([machine(2, 'Loader\n\u202eC', '2026-05-21')]));
    strict_1.default.ok(answer.outcome === 'done');
    strict_1.default.deepEqual([answer.rows[0].titles.machine, answer.rows[0].values.name], ['Loader C', 'Loader C']);
});
(0, node_test_1.default)('one page asks the same question once, and several companies are all or none', async () => {
    let reads = 0;
    const page = (0, company_query_run_js_1.companyQuestions)({
        door: door(MACHINES, {
            read: (company, ...given) => {
                reads += 1;
                return company === 'closed'
                    ? Promise.resolve({ kind: 'refused', reason: 'tooManyRows' })
                    : door().read(company, ...given);
            },
        }),
    });
    const plan = planned(IDLE);
    const cards = await Promise.all(Array.from({ length: 6 }, () => page.ask({ plan, company: COMPANY })));
    strict_1.default.equal(reads, 1, 'six cards on one query read it more than once');
    strict_1.default.ok(cards.every(({ outcome }) => outcome === 'done'));
    const all = await page.askAll({ plan }, [COMPANY, 'closed']);
    strict_1.default.ok('outcome' in all && all.reason === 'tooManyRows');
    const eleven = Array.from({ length: 11 }, (_, at) => String(at));
    const most = await page.askAll({ plan }, eleven);
    strict_1.default.ok('outcome' in most && most.reason === 'tooManyCompanies');
});
(0, node_test_1.default)('places go round between customers, and one ceiling holds for all sets together', async () => {
    const ceiling = new logic_block_runtime_js_1.IsolateCeiling(2);
    const saves = new logic_block_runtime_js_1.LogicBlockEvaluationSlots({ perTenant: 2, process: 8, waiting: 2, waitMs: 1_000 }, ceiling);
    const queries = new logic_block_runtime_js_1.LogicBlockEvaluationSlots({ perTenant: 1, process: 4, waiting: 4, waitMs: 1_000, spare: 1 }, ceiling);
    const first = (await queries.acquire('a', 'p1'));
    const order = [];
    const waits = [
        ['a', 'p2'],
        ['a', 'p3'],
        ['b', 'p4'],
    ].map(async ([tenant, person]) => {
        const release = await queries.acquire(tenant, person);
        order.push(person);
        release();
    });
    // A save still finds the room that queries leave it.
    const save = await saves.acquire('c');
    strict_1.default.ok(save, 'queries took the room of a save');
    strict_1.default.equal(await queries.acquire('a', 'p2'), null, 'one person waits in two places');
    save();
    first();
    await Promise.all(waits);
    strict_1.default.deepEqual(order, ['p4', 'p2', 'p3'], 'one customer went twice');
    strict_1.default.equal(company_query_run_js_1.COMPANY_QUERY_SLOTS.active('a'), 0);
});
(0, node_test_1.default)('a query is a source of the shared catalogue, and what it rests on is worked out', () => {
    const [source, ...others] = sourcesOf((0, company_code_fixture_js_1.idleDesign)());
    strict_1.default.equal(others.length, 0);
    strict_1.default.equal(source.sourceId, (0, index_js_1.companyQuerySourceId)('idle-loaders'));
    strict_1.default.deepEqual(source.parts[0].rests, {
        queryIds: [
            'tenant.sample:query.machine_list',
            'tenant.sample:query.request_list',
        ],
        fieldIds: [
            'tenant.sample:field.machine_back',
            'tenant.sample:field.machine_name',
            'tenant.sample:field.machine_sort',
            'tenant.sample:field.request_answer',
            'tenant.sample:field.request_day',
            'tenant.sample:field.request_name',
            'tenant.sample:field.request_sort',
        ],
        wholeQueryIds: [
            'tenant.sample:query.machine_list',
            'tenant.sample:query.request_list',
        ],
    });
    strict_1.default.deepEqual(source.columns.map(({ label, value }) => [label, value.kind]), [
        ['Machine', 'record'],
        ['Machine', 'text'],
        ['Name', 'text'],
        ['Days idle', 'count'],
        ['Requests refused', 'count'],
    ]);
    strict_1.default.equal(sourcesOf((0, company_code_fixture_js_1.idleDesign)([])).length, 0);
});
(0, node_test_1.default)('its answer stands in the catalogue as any engine writes its rows', async () => {
    const answer = await ask(IDLE);
    strict_1.default.ok(answer.outcome === 'done');
    const relation = (0, company_query_source_js_1.companyQueryRelation)(planned(IDLE), answer);
    const [source] = sourcesOf((0, company_code_fixture_js_1.idleDesign)());
    const declared = source.columns.map(({ columnId }) => columnId).sort();
    for (const { values } of relation.rows)
        strict_1.default.deepEqual(Object.keys(values).sort(), declared);
    strict_1.default.deepEqual(relation.rows[0], {
        rowId: IDS[2],
        values: {
            'company.query:column.idle-loaders.machine': `tenant.sample:entity.machine ${IDS[2]}`,
            'company.query:title.idle-loaders.machine': 'Loader C',
            'company.query:column.idle-loaders.name': 'Loader C',
            'company.query:column.idle-loaders.days': '40',
            'company.query:column.idle-loaders.missed': '2',
        },
    });
});
(0, node_test_1.default)('a query whose field is gone goes idle alone', async () => {
    const other = index_js_1.LogicBlockDefinitionSchema.parse({
        ...structuredClone(company_code_fixture_js_1.IDLE_LOADERS),
        logicBlockId: 'idle-too',
    });
    const read = other.looksUp.reads[1];
    read.columns[1] = {
        key: 'day',
        of: 'tenant.sample:field.request_gone',
    };
    const design = (0, company_code_fixture_js_1.idleDesign)([IDLE, other]);
    strict_1.default.deepEqual(sourcesOf(design).map(({ sourceId }) => sourceId), [(0, index_js_1.companyQuerySourceId)('idle-loaders')]);
    const queries = (0, index_js_1.companyQueries)(design);
    strict_1.default.match(String(queries.of('idle-too')), /does not show/u);
    strict_1.default.equal(told(await ask(other)), 'idle');
});
(0, node_test_1.default)('thirty-two queries walk the design once', () => {
    const design = (0, company_code_fixture_js_1.idleDesign)(Array.from({ length: 32 }, (_, at) => ({
        ...IDLE,
        logicBlockId: `idle-${String(at)}`,
    })));
    let walks = 0;
    const counted = new Proxy(design, {
        get(target, key, receiver) {
            if (key === 'fields')
                walks += 1;
            return Reflect.get(target, key, receiver);
        },
    });
    const queries = (0, index_js_1.companyQueries)(counted);
    for (const id of queries.ids)
        strict_1.default.equal(typeof queries.of(id), 'object', String(queries.of(id)));
    // `rows` looks at a section twice: is it there, and the section.
    strict_1.default.ok(walks <= 2, `the design was walked for each query: ${String(walks)}`);
});
(0, node_test_1.default)('what a query names is there, fits, and says its currency and places', () => {
    const change = (at, columns, ports) => {
        const block = structuredClone(company_code_fixture_js_1.IDLE_LOADERS);
        block.looksUp.reads[at].columns = columns;
        if (ports)
            block.inputs[at + 2].columns = ports;
        return (0, index_js_1.companyQueryProblem)((0, company_code_fixture_js_1.idleDesign)([]), block);
    };
    const F = 'tenant.sample:field.';
    const port = (key, type) => ({ key, label: key, type });
    strict_1.default.equal((0, index_js_1.companyQueryProblem)((0, company_code_fixture_js_1.idleDesign)([]), company_code_fixture_js_1.IDLE_LOADERS), null);
    const worth = { key: 'worth', of: `${F}request_worth`, decimals: 2 };
    strict_1.default.match(change(1, [worth], [port('worth', 'integer')]), /read its currency beside it/u);
    strict_1.default.equal(change(1, [worth, { key: 'money', of: `${F}request_worth`, as: 'currency' }], [port('worth', 'integer'), port('money', 'text')]), null);
    strict_1.default.match(change(1, [{ ...worth, decimals: 0 }], [port('worth', 'integer')]), /2 decimal places; say so/u);
    strict_1.default.match(change(1, [{ key: 'day', of: `${F}request_sort` }], [port('day', 'date')]), /cannot be read from “Kind” that way/u);
    // A link hands in a record of its kind, and its name.
    strict_1.default.equal(change(1, [
        { key: 'which', of: 'tenant.sample:relation.request_machine' },
        {
            key: 'called',
            of: 'tenant.sample:relation.request_machine',
            as: 'title',
        },
    ], [port('which', 'text'), port('called', 'text')]), null);
});
