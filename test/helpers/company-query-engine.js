"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.woodByKiln = exports.slowness = exports.firings = exports.HEAT = exports.FIRINGS = void 0;
/**
 * CODE-READ-1: an engine that only the test registers, for a trade no code
 * names: what each firing of a kiln burnt, and how hot a kiln is now. It rests
 * on the kilns' own list, and its cost on a field of the skiffs that a role may
 * be kept from.
 */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const company_query_fixture_js_1 = require("./company-query-fixture.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const P = 'acme.pottery';
exports.FIRINGS = `${P}:source.firings`;
/** The same firings, whose unit, or whose kiln's name, rests on a field a role
 * may be kept from: there only for a design that reads them. */
const KEPT = {
    unit: `${P}:source.firings_unit_kept`,
    title: `${P}:source.firings_name_kept`,
};
exports.HEAT = `${P}:figure.heat`;
const C = {
    kiln: `${P}:column.kiln`,
    title: `${P}:column.kiln_name`,
    day: `${P}:column.day`,
    wood: `${P}:column.wood`,
    unit: `${P}:column.unit`,
    cost: `${P}:column.cost`,
};
const rests = {
    queryIds: [`northstar.app:query.${company_query_fixture_js_1.KILN}_list`],
    fieldIds: [(0, role_reads_fixture_js_1.field)(`${company_query_fixture_js_1.KILN}_last_fired`)],
};
const worthRests = {
    rests: { queryIds: [], fieldIds: [(0, role_reads_fixture_js_1.field)(`${company_query_fixture_js_1.SKIFF}_worth`)] },
};
const firingsSource = (sourceId, kept) => ({
    sourceId,
    label: 'Firings',
    row: 'One firing of a kiln.',
    columns: [
        {
            columnId: C.kiln,
            label: 'Kiln',
            value: {
                kind: 'record',
                typeIds: [(0, role_reads_fixture_js_1.entity)(company_query_fixture_js_1.KILN)],
                title: { columnId: C.title },
            },
        },
        {
            columnId: C.title,
            label: 'Kiln',
            value: { kind: 'text' },
            ...(kept === 'title' && worthRests),
        },
        { columnId: C.day, label: 'Day', value: { kind: 'date' } },
        {
            columnId: C.wood,
            label: 'Wood',
            value: { kind: 'quantity', unit: { columnId: C.unit } },
        },
        {
            columnId: C.unit,
            label: 'Unit',
            value: { kind: 'text' },
            ...(kept === 'unit' && worthRests),
        },
        {
            columnId: C.cost,
            label: 'Cost',
            value: { kind: 'money', currency: 'CAD' },
            rests: {
                queryIds: [],
                fieldIds: [(0, role_reads_fixture_js_1.field)(`${company_query_fixture_js_1.SKIFF}_worth`)],
            },
        },
    ],
    standsFor: { columnId: C.kiln },
    parts: [{ partId: `${P}:part.all`, label: 'Firings', rests }],
    speaksOf: 'now',
    companies: 'one',
    order: [{ columnId: C.day, direction: 'ascending' }],
    limits: { rows: 100 },
});
/** What the engine knows, by the kiln: set by the test. */
exports.firings = [];
(0, index_js_1.registerEngineSourceProvider)({
    provider: P,
    sources: (revision) => {
        const { entities = [], logicBlocks = [] } = revision;
        if (!entities.some(({ entityId }) => entityId === (0, role_reads_fixture_js_1.entity)(company_query_fixture_js_1.KILN)))
            return [];
        const named = JSON.stringify(logicBlocks);
        return [
            firingsSource(exports.FIRINGS),
            ...['unit', 'title']
                .filter((kept) => named.includes(KEPT[kept]))
                .map((kept) => firingsSource(KEPT[kept], kept)),
        ];
    },
    figures: (revision) => revision.entities?.some(({ entityId }) => entityId === (0, role_reads_fixture_js_1.entity)(company_query_fixture_js_1.KILN))
        ? [
            {
                figureId: exports.HEAT,
                ofTypeId: (0, role_reads_fixture_js_1.entity)(company_query_fixture_js_1.KILN),
                label: 'Heat now',
                value: { kind: 'count', unit: 'degrees' },
                rests,
                known: 'every',
                speaksOf: 'now',
                limits: { rows: 100 },
            },
        ]
        : [],
});
/** How long the engine takes for its rows. */
exports.slowness = { ms: 0 };
(0, engine_source_reads_js_1.registerEngineSourceReader)({
    provider: P,
    source: async (at) => {
        await new Promise((done) => setTimeout(done, exports.slowness.ms));
        return {
            kind: 'rows',
            rows: exports.firings.map(({ kiln, name, wood }, n) => ({
                rowId: String(n),
                values: {
                    [C.kiln]: `${(0, role_reads_fixture_js_1.entity)(company_query_fixture_js_1.KILN)} ${kiln}`,
                    [C.title]: name,
                    [C.day]: at.companies[0].day,
                    [C.wood]: wood,
                    [C.unit]: 'cord',
                    [C.cost]: '12.50',
                },
            })),
        };
    },
    figure: (_at, _figureId, recordIds) => Promise.resolve({
        kind: 'rows',
        rows: exports.firings
            .filter(({ kiln }) => !recordIds || recordIds.includes(kiln))
            .map(({ kiln, heat }) => ({ rowId: kiln, values: { [exports.HEAT]: heat } })),
    }),
});
/** "How much wood did each kiln take, and how hot is it?" */
const woodByKiln = (withCost = false, kept) => (0, company_query_fixture_js_1.compiledQuery)({
    logicBlockId: kept
        ? `wood-${kept}-kept`
        : withCost
            ? 'wood-and-cost'
            : 'wood-by-kiln',
    label: 'Wood by kiln',
    description: 'Adds up the wood of the firings of each kiln.',
    inputs: [
        {
            key: 'firings',
            label: 'Firings',
            type: 'rows',
            columns: [
                { key: 'kiln', label: 'Kiln', type: 'text' },
                { key: 'wood', label: 'Wood', type: 'integer' },
                { key: 'unit', label: 'Unit', type: 'text' },
                ...(withCost
                    ? [{ key: 'cost', label: 'Cost', type: 'integer' }]
                    : []),
            ],
        },
        {
            key: 'kilns',
            label: 'Kilns',
            type: 'rows',
            columns: [
                { key: 'id', label: 'Kiln', type: 'text' },
                { key: 'heat', label: 'Heat', type: 'integer', optional: true },
            ],
        },
    ],
    outputs: [
        {
            key: 'taken',
            label: 'Taken',
            type: 'rows',
            columns: [
                { key: 'kiln', label: 'Kiln', type: 'text' },
                { key: 'wood', label: 'Wood', type: 'integer' },
                { key: 'unit', label: 'Unit', type: 'text' },
                { key: 'heat', label: 'Heat', type: 'integer', optional: true },
            ],
        },
    ],
    body: [
        'const taken = input.kilns.flatMap(({ id, heat }) => {',
        '  const mine = input.firings.filter(({ kiln }) => kiln === id);',
        "  return mine.length ? [{ kiln: id, wood: mine.reduce((all, { wood }) => all + wood, 0), unit: mine[0]?.unit ?? '', heat }] : [];",
        '});',
        'return { taken };',
    ].join('\n'),
    examples: [
        {
            label: 'Nothing burnt',
            input: { firings: [], kilns: [{ id: 'a', heat: null }] },
            output: { taken: [] },
        },
    ],
    looksUp: {
        reads: [
            {
                port: 'firings',
                from: { kind: 'source', sourceId: kept ? KEPT[kept] : exports.FIRINGS },
                columns: [
                    { key: 'kiln', of: C.kiln },
                    { key: 'wood', of: C.wood, decimals: 2 },
                    { key: 'unit', of: C.wood, as: 'unit' },
                    ...(withCost ? [{ key: 'cost', of: C.cost, decimals: 2 }] : []),
                ],
                most: 50,
            },
            {
                port: 'kilns',
                from: {
                    kind: 'records',
                    queryId: `northstar.app:query.${company_query_fixture_js_1.KILN}_list`,
                },
                columns: [
                    { key: 'id', itself: true },
                    { key: 'heat', of: exports.HEAT },
                ],
                most: 50,
            },
        ],
        gives: {
            kind: 'rows',
            port: 'taken',
            row: 'One kiln',
            columns: [
                { key: 'kiln', value: { kind: 'record', typeId: (0, role_reads_fixture_js_1.entity)(company_query_fixture_js_1.KILN) } },
                {
                    key: 'wood',
                    value: { kind: 'quantity', unit: { column: 'unit' }, decimals: 2 },
                },
                { key: 'unit', value: { kind: 'text' } },
                { key: 'heat', value: { kind: 'count', unit: 'degrees' } },
            ],
            standsFor: 'kiln',
        },
    },
});
exports.woodByKiln = woodByKiln;
