"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.seesKeepers = exports.tradesRelease = exports.listOverQuery = exports.trades = exports.ownSkiffs = exports.hideAnswers = exports.hideWorth = exports.QUERIES = exports.ownWorth = exports.dearSkiffs = exports.coldKilns = exports.compiledQuery = exports.TRADES = exports.option = exports.REPAIR = exports.SKIFF = exports.REQUEST = exports.KILN = void 0;
/**
 * CODE-READ-1: two trades that no code names. A pottery with kilns and requests
 * to fire, and a boat yard with skiffs, their repairs and keepers. Each has a
 * query of its own. Invented words and figures only.
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
exports.KILN = 'custom_kilns';
exports.REQUEST = 'custom_firing_requests';
exports.SKIFF = 'custom_skiffs';
exports.REPAIR = `${exports.SKIFF}_lines`;
const query = (type) => `northstar.app:query.${type}_list`;
const option = (local) => `northstar.app:option.${local}`;
exports.option = option;
const set = (patches) => ({ kind: 'changeSet', patches });
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const KIND = { label: 'Kind', type: 'choice', options: ['Gas', 'Wood'] };
exports.TRADES = [
    set([
        type('Kilns', [KIND, { label: 'Last fired', type: 'date' }]),
        type('Firing requests', [
            KIND,
            { label: 'Day', type: 'date' },
            { label: 'Answer', type: 'choice', options: ['Taken', 'Refused'] },
        ]),
        type('Skiffs', [{ label: 'Worth', type: 'decimal', scale: 2 }]),
        {
            kind: 'addLineTable',
            entity: (0, role_reads_fixture_js_1.entity)(exports.SKIFF),
            label: 'Repairs',
            fields: [
                { label: 'What', type: 'text', required: true },
                { label: 'Cost', type: 'decimal', scale: 2, required: true },
            ],
        },
        {
            kind: 'addLink',
            entity: (0, role_reads_fixture_js_1.entity)(exports.SKIFF),
            label: 'Keeper',
            target: (0, role_reads_fixture_js_1.entity)('party'),
            required: false,
        },
    ]),
];
const compiledQuery = (block) => {
    const parsed = index_js_1.LogicBlockDefinitionSchema.parse(block);
    return { ...parsed, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(parsed) };
};
exports.compiledQuery = compiledQuery;
const text = (key, label) => ({ key, label, type: 'text' });
const number = (key, label) => ({
    key,
    label,
    type: 'integer',
});
/** "Which kilns stood cold for more than so many days while we refused a
 * request for that kind?" */
const coldKilns = (most = 500) => (0, exports.compiledQuery)({
    logicBlockId: 'cold-kilns',
    label: 'Cold kilns while we refused a firing',
    description: 'Kilns not fired for longer than the days asked for.',
    inputs: [
        { key: 'today', label: 'Today', type: 'date' },
        number('longerThan', 'Cold for more than (days)'),
        {
            key: 'kilns',
            label: 'Kilns',
            type: 'rows',
            columns: [
                text('id', 'Kiln'),
                text('sort', 'Kind'),
                { key: 'fired', label: 'Last fired', type: 'date', optional: true },
            ],
        },
        {
            key: 'refused',
            label: 'Refused',
            type: 'rows',
            columns: [
                text('sort', 'Kind'),
                { key: 'day', label: 'Day', type: 'date' },
            ],
        },
    ],
    outputs: [
        {
            key: 'cold',
            label: 'Cold kilns',
            type: 'rows',
            columns: [
                text('kiln', 'Kiln'),
                number('days', 'Days cold'),
                number('missed', 'Refused'),
            ],
        },
    ],
    body: [
        "const at = (day: string) => { const [y, m, d] = day.split('-').map(Number) as [number, number, number]; const a = Math.floor((14 - m) / 12); const yy = y + 4800 - a; const mm = m + 12 * a - 3; return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400); };",
        'const cold = input.kilns.flatMap(({ id, sort, fired }) => {',
        '  if (fired === null) return [];',
        '  const days = at(input.today) - at(fired);',
        '  const missed = input.refused.filter((one) => one.sort === sort && one.day >= fired).length;',
        '  return days > input.longerThan && missed > 0 ? [{ kiln: id, days, missed }] : [];',
        '});',
        'return { cold: cold.sort((a, b) => b.days - a.days) };',
    ].join('\n'),
    examples: [
        {
            label: 'One of two',
            input: {
                today: '2026-06-30',
                longerThan: 20,
                kilns: [
                    { id: 'a', sort: 'gas', fired: '2026-06-05' },
                    { id: 'b', sort: 'gas', fired: null },
                ],
                refused: [{ sort: 'gas', day: '2026-06-10' }],
            },
            output: { cold: [{ kiln: 'a', days: 25, missed: 1 }] },
        },
    ],
    looksUp: {
        reads: [
            {
                port: 'kilns',
                from: { kind: 'records', queryId: query(exports.KILN) },
                columns: [
                    { key: 'id', itself: true },
                    { key: 'sort', of: (0, role_reads_fixture_js_1.field)(`${exports.KILN}_kind`), as: 'label' },
                    { key: 'fired', of: (0, role_reads_fixture_js_1.field)(`${exports.KILN}_last_fired`) },
                ],
                most,
            },
            {
                port: 'refused',
                from: { kind: 'records', queryId: query(exports.REQUEST) },
                columns: [
                    { key: 'sort', of: (0, role_reads_fixture_js_1.field)(`${exports.REQUEST}_kind`), as: 'label' },
                    { key: 'day', of: (0, role_reads_fixture_js_1.field)(`${exports.REQUEST}_day`) },
                ],
                only: [
                    {
                        of: (0, role_reads_fixture_js_1.field)(`${exports.REQUEST}_answer`),
                        value: (0, exports.option)(`${exports.REQUEST}_answer_refused`),
                    },
                ],
                most: 500,
            },
        ],
        asks: [
            { port: 'today', start: { kind: 'today' }, fixed: true },
            { port: 'longerThan', start: { kind: 'value', value: 20 } },
        ],
        gives: {
            kind: 'rows',
            port: 'cold',
            row: 'One kiln that stood cold',
            columns: [
                { key: 'kiln', value: { kind: 'record', typeId: (0, role_reads_fixture_js_1.entity)(exports.KILN) } },
                { key: 'days', value: { kind: 'count', unit: 'days' } },
                { key: 'missed', value: { kind: 'count', unit: 'requests' } },
            ],
            standsFor: 'kiln',
        },
    },
});
exports.coldKilns = coldKilns;
/** "Which skiffs cost more to repair than they are worth?" */
const dearSkiffs = (onlyOwn = false) => (0, exports.compiledQuery)({
    logicBlockId: onlyOwn ? 'my-dear-skiffs' : 'dear-skiffs',
    label: 'Skiffs repaired for more than they are worth',
    description: 'Adds up the repairs of each skiff.',
    inputs: [
        {
            key: 'skiffs',
            label: 'Skiffs',
            type: 'rows',
            columns: [
                text('id', 'Skiff'),
                { ...number('worth', 'Worth'), optional: true },
                { ...text('keeper', 'Keeper'), optional: true },
            ],
        },
        {
            key: 'repairs',
            label: 'Repairs',
            type: 'rows',
            columns: [text('skiff', 'Skiff'), number('cost', 'Cost')],
        },
    ],
    outputs: [
        {
            key: 'dear',
            label: 'Dear skiffs',
            type: 'rows',
            columns: [
                text('skiff', 'Skiff'),
                { ...text('keeper', 'Keeper'), type: 'text' },
                number('over', 'Over its worth'),
            ],
        },
    ],
    body: [
        'const dear = input.skiffs.flatMap(({ id, worth, keeper }) => {',
        '  const spent = input.repairs.filter(({ skiff }) => skiff === id).reduce((all, { cost }) => all + cost, 0);',
        "  return worth !== null && spent > worth ? [{ skiff: id, keeper: keeper ?? 'nobody', over: spent - worth }] : [];",
        '});',
        'return { dear };',
    ].join('\n'),
    examples: [
        {
            label: 'One over by 5.50',
            input: {
                skiffs: [{ id: 'a', worth: 10000, keeper: null }],
                repairs: [
                    { skiff: 'a', cost: 6000 },
                    { skiff: 'a', cost: 4550 },
                ],
            },
            output: { dear: [{ skiff: 'a', keeper: 'nobody', over: 550 }] },
        },
    ],
    looksUp: {
        reads: [
            {
                port: 'skiffs',
                from: { kind: 'records', queryId: query(exports.SKIFF) },
                columns: [
                    { key: 'id', itself: true },
                    { key: 'worth', of: (0, role_reads_fixture_js_1.field)(`${exports.SKIFF}_worth`), decimals: 2 },
                    { key: 'keeper', of: (0, role_reads_fixture_js_1.relation)(`${exports.SKIFF}_keeper`), as: 'title' },
                ],
                most: 500,
                ...(onlyOwn && { onlyOwn: true }),
            },
            {
                port: 'repairs',
                from: { kind: 'records', queryId: query(exports.REPAIR) },
                columns: [
                    { key: 'skiff', of: (0, role_reads_fixture_js_1.relation)(`${exports.REPAIR}_parent`) },
                    { key: 'cost', of: (0, role_reads_fixture_js_1.field)(`${exports.REPAIR}_cost`), decimals: 2 },
                ],
                most: 500,
                ...(onlyOwn && { onlyOwn: true }),
            },
        ],
        gives: {
            kind: 'rows',
            port: 'dear',
            row: 'One skiff',
            columns: [
                { key: 'skiff', value: { kind: 'record', typeId: (0, role_reads_fixture_js_1.entity)(exports.SKIFF) } },
                { key: 'keeper', value: { kind: 'text' } },
                {
                    key: 'over',
                    value: { kind: 'quantity', unit: 'marks', decimals: 2 },
                },
            ],
            standsFor: 'skiff',
        },
    },
});
exports.dearSkiffs = dearSkiffs;
const save = (block) => ({
    kind: 'saveLogicBlock',
    block,
});
/** The skiffs that are the reader's own, each with what it is worth: no link to
 * a record that all companies share. */
const ownWorth = () => (0, exports.compiledQuery)({
    logicBlockId: 'my-worth',
    label: 'What my skiffs are worth',
    description: 'Each skiff with its worth.',
    inputs: [
        {
            key: 'skiffs',
            label: 'Skiffs',
            type: 'rows',
            columns: [
                text('id', 'Skiff'),
                { ...number('worth', 'Worth'), optional: true },
            ],
        },
    ],
    outputs: [
        {
            key: 'all',
            label: 'Skiffs',
            type: 'rows',
            columns: [text('skiff', 'Skiff'), number('worth', 'Worth')],
        },
    ],
    body: 'return { all: input.skiffs.map(({ id, worth }) => ({ skiff: id, worth: worth ?? 0 })) };',
    examples: [
        {
            label: 'One of 100',
            input: { skiffs: [{ id: 'a', worth: 10000 }] },
            output: { all: [{ skiff: 'a', worth: 10000 }] },
        },
    ],
    looksUp: {
        reads: [
            {
                port: 'skiffs',
                from: { kind: 'records', queryId: query(exports.SKIFF) },
                columns: [
                    { key: 'id', itself: true },
                    { key: 'worth', of: (0, role_reads_fixture_js_1.field)(`${exports.SKIFF}_worth`), decimals: 2 },
                ],
                most: 500,
                onlyOwn: true,
            },
        ],
        gives: {
            kind: 'rows',
            port: 'all',
            row: 'A skiff.',
            columns: [
                { key: 'skiff', value: { kind: 'record', typeId: (0, role_reads_fixture_js_1.entity)(exports.SKIFF) } },
                {
                    key: 'worth',
                    value: { kind: 'money', currency: 'USD', decimals: 2 },
                },
            ],
            standsFor: 'skiff',
        },
    },
});
exports.ownWorth = ownWorth;
const QUERIES = () => [(0, exports.coldKilns)(), (0, exports.dearSkiffs)(), (0, exports.dearSkiffs)(true)].map(save);
exports.QUERIES = QUERIES;
const role = {
    kind: 'declareRoleReads',
    roleKey: role_reads_fixture_js_1.TECHNICIAN,
};
exports.hideWorth = {
    ...role,
    entity: (0, role_reads_fixture_js_1.entity)(exports.SKIFF),
    hiddenFields: [(0, role_reads_fixture_js_1.field)(`${exports.SKIFF}_worth`)],
};
/** Whether a request was refused is kept from the technician. */
exports.hideAnswers = {
    ...role,
    entity: (0, role_reads_fixture_js_1.entity)(exports.REQUEST),
    hiddenFields: [(0, role_reads_fixture_js_1.field)(`${exports.REQUEST}_answer`)],
};
exports.ownSkiffs = {
    ...role,
    entity: (0, role_reads_fixture_js_1.entity)(exports.SKIFF),
    hiddenFields: [],
    ownBy: (0, role_reads_fixture_js_1.relation)(`${exports.SKIFF}_keeper`),
};
/** The two trades, a role for the technician, and what is changed after. */
const trades = (...changes) => (0, role_reads_fixture_js_1.shopOf)([...role_reads_fixture_js_1.SHOP, ...exports.TRADES], role_reads_fixture_js_1.technicianRole, ...changes);
exports.trades = trades;
/** The ordinary List of kilns once more, with the query's rows in it: what the
 * list block writes when a company chooses a source for a list. */
const listOverQuery = (authored, logicBlockId, record, figure, format) => {
    const from = authored.surfaces.find(({ surfaceId }) => surfaceId === `northstar.app:surface.${exports.KILN}_list`);
    const local = logicBlockId.replaceAll('-', '_');
    const column = (field, label, at) => ({
        columnId: field,
        field,
        label,
        orderKey: at * 10,
        priority: at - 1,
        role: at === 1 ? 'title' : 'value',
        sortable: true,
    });
    return {
        ...JSON.parse(JSON.stringify(from).replaceAll(`${exports.KILN}_list_`, `${local}_list_`)),
        surfaceId: listSurface(logicBlockId),
        label: `List of ${logicBlockId}`,
        list: {
            ...from.list,
            source: { sourceId: (0, index_js_1.companyQuerySourceId)(logicBlockId) },
            columns: [
                column((0, index_js_1.companyQueryTitleId)(logicBlockId, record), 'Name', 1),
                {
                    ...column((0, index_js_1.companyQueryColumnId)(logicBlockId, figure), 'Figure', 2),
                    ...(format && { format }),
                },
            ],
            defaultSort: [],
        },
    };
};
exports.listOverQuery = listOverQuery;
const listSurface = (logicBlockId) => `northstar.app:surface.${logicBlockId.replaceAll('-', '_')}_list`;
const tradesRelease = (...changes) => (0, role_reads_fixture_js_1.installed)((authored) => changes.length === 0
    ? authored
    : {
        ...authored,
        surfaces: [
            ...authored.surfaces,
            (0, exports.listOverQuery)(authored, 'cold-kilns', 'kiln', 'days'),
            (0, exports.listOverQuery)(authored, 'dear-skiffs', 'skiff', 'over'),
            ...(authored.logicBlocks ?? []).flatMap(({ logicBlockId }) => logicBlockId === 'my-worth'
                ? (0, exports.listOverQuery)(authored, logicBlockId, 'skiff', 'worth', 'money')
                : logicBlockId === 'wood-by-kiln'
                    ? (0, exports.listOverQuery)(authored, logicBlockId, 'kiln', 'heat')
                    : []),
        ],
    }, [...exports.TRADES, role_reads_fixture_js_1.technicianRole, ...changes]);
exports.tradesRelease = tradesRelease;
/** The technician may also see who the contacts of the company are. */
const seesKeepers = (authored) => (0, role_reads_fixture_js_1.technicianRole)(authored, ['northstar.app:permission.party_read']);
exports.seesKeepers = seesKeepers;
