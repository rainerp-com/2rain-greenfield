"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const list_conditions_js_1 = require("../../packages/canonical-model/src/list-conditions.js");
const source_list_js_1 = require("../../packages/canonical-model/src/source-list.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const view_condition_fixture_js_1 = require("../helpers/view-condition-fixture.js");
const rests = { queryIds: ['acme.test:query.kiln_list'], fieldIds: [] };
const figure = {
    figureId: 'acme.test:figure.kiln_left',
    ofTypeId: 'acme.test:entity.kiln',
    label: 'Left to pay',
    value: {
        kind: 'money',
        currency: { columnId: 'acme.test:figure.kiln_currency' },
    },
    beside: [
        {
            columnId: 'acme.test:figure.kiln_currency',
            label: 'Currency',
            value: { kind: 'text' },
        },
    ],
    rests,
    known: 'every',
    speaksOf: 'now',
    limits: { rows: 100 },
};
const source = {
    sourceId: 'acme.test:source.firings',
    label: 'Firings',
    row: 'One firing of a kiln.',
    columns: [
        {
            columnId: 'acme.test:column.kiln',
            label: 'Kiln',
            value: { kind: 'record', typeIds: ['acme.test:entity.kiln'] },
        },
        {
            columnId: 'acme.test:column.day',
            label: 'Day',
            value: { kind: 'date' },
        },
    ],
    standsFor: { columnId: 'acme.test:column.kiln' },
    parts: [{ partId: 'acme.test:part.firings', label: 'Firings', rests }],
    speaksOf: 'now',
    companies: 'one',
    narrowedBy: ['acme.test:column.kiln'],
    order: [{ columnId: 'acme.test:column.day', direction: 'ascending' }],
    limits: { rows: 100 },
};
let asked = 0;
(0, engine_sources_js_1.registerEngineSourceProvider)({
    provider: 'acme.test',
    figures: (revision) => {
        asked += 1;
        return revision.figures ?? [];
    },
    sources: (revision) => revision.sources ?? [],
});
(0, node_test_1.test)('a design without the part declares nothing; with it, each entry says who answers', () => {
    const none = (0, engine_sources_js_1.engineCatalogue)({});
    strict_1.default.equal(none.figures.size + none.sources.size, 0);
    const { figures, figuresOf, sources, problems } = (0, engine_sources_js_1.engineCatalogue)({
        figures: [figure],
        sources: [source],
    });
    strict_1.default.deepEqual(problems, []);
    strict_1.default.deepEqual([...figures.values()], [{ ...figure, provider: 'acme.test' }]);
    strict_1.default.deepEqual(figuresOf.get('acme.test:entity.kiln'), [
        { ...figure, provider: 'acme.test' },
    ]);
    strict_1.default.equal(figuresOf.get('acme.test:entity.other'), undefined);
    strict_1.default.deepEqual(sources.get('acme.test:source.firings'), {
        ...source,
        provider: 'acme.test',
    });
});
(0, node_test_1.test)('entries stand in the order of their IDs, however an engine lists them', () => {
    const later = { ...figure, figureId: 'acme.test:figure.zz' };
    strict_1.default.deepEqual([...(0, engine_sources_js_1.engineCatalogue)({ figures: [later, figure] }).figures.keys()], ['acme.test:figure.kiln_left', 'acme.test:figure.zz']);
});
(0, node_test_1.test)('an entry that is not well formed is missing alone, and says why', () => {
    const said = (declared, why) => {
        const other = { ...figure, figureId: 'acme.test:figure.sound' };
        const { figures, sources, problems } = (0, engine_sources_js_1.engineCatalogue)({
            figures: [other, ...(declared.figures ?? [])],
            sources: declared.sources ?? [],
        });
        strict_1.default.equal(problems.length, 1);
        strict_1.default.match(problems[0], why);
        strict_1.default.ok(figures.has('acme.test:figure.sound'), 'the others stand');
        strict_1.default.equal(sources.size, 0);
    };
    said({ figures: [{ ...figure, rests: { queryIds: [], fieldIds: [] } }] }, /rests on no right/u);
    said({ figures: [{ ...figure, limits: { rows: 0 } }] }, /has no limit/u);
    said({ figures: [{ ...figure, beside: [] }] }, /goes with a text column that is not there/u);
    said({ figures: [figure, figure] }, /declared twice/u);
    said({ sources: [{ ...source, parts: [] }] }, /rests on no right/u);
    const none = { columnId: 'acme.test:column.none' };
    said({
        sources: [{ ...source, standsFor: { columnId: 'acme.test:column.day' } }],
    }, /stands for a record that no column names/u);
    said({ sources: [{ ...source, order: [{ ...none, direction: 'ascending' }] }] }, /ordered by a column it does not have/u);
    said({ sources: [{ ...source, narrowedBy: [none.columnId] }] }, /narrowed or held together by a column it does not have/u);
    said({
        sources: [
            {
                ...source,
                columns: source.columns.map((column) => ({
                    ...column,
                    known: 'shown',
                })),
            },
        ],
    }, /known for one page only/u);
});
(0, node_test_1.test)('a change asks each engine once, however many views and fields it has', () => {
    const VIEWS = 8;
    const TYPES = 100;
    const plain = (0, view_condition_fixture_js_1.authoredWith)(false);
    const entities = Array.from({ length: TYPES }, (_, n) => ({
        entityId: `acme.test:entity.t${String(n)}`,
    }));
    asked = 0;
    const catalogue = (0, engine_sources_js_1.engineCatalogue)(plain);
    for (const { entityId } of entities)
        for (let view = 0; view < VIEWS; view += 1)
            (0, list_conditions_js_1.listConditionValues)(plain, entityId, [], catalogue);
    strict_1.default.equal(asked, 1, 'the design was walked once for each view');
    // What Customize offers for every list of a real design.
    asked = 0;
    (0, index_js_1.customizationTargets)(plain);
    strict_1.default.ok(asked <= 1, `asked ${String(asked)} times for one design`);
});
(0, node_test_1.test)('one provider and one reader a key; a declaration nobody reads is an error', () => {
    strict_1.default.throws(() => (0, engine_sources_js_1.registerEngineSourceProvider)({ provider: 'acme.test' }), /registered twice/u);
    strict_1.default.throws(() => (0, engine_source_reads_js_1.engineSourceReader)('acme.test'), /has no reader/u);
    const reader = { provider: 'acme.test' };
    (0, engine_source_reads_js_1.registerEngineSourceReader)(reader);
    (0, engine_source_reads_js_1.registerEngineSourceReader)(reader);
    strict_1.default.equal((0, engine_source_reads_js_1.engineSourceReader)('acme.test'), reader);
    strict_1.default.throws(() => (0, engine_source_reads_js_1.registerEngineSourceReader)({ provider: 'acme.test' }), /registered twice/u);
});
(0, node_test_1.test)('the halves of one engine may be registered apart, none in the place of another', () => {
    const key = 'acme.halves';
    const source = async () => ({ kind: 'rows', rows: [] });
    const figure = source;
    (0, engine_source_reads_js_1.registerEngineSourceReader)({ provider: key, source });
    (0, engine_source_reads_js_1.registerEngineSourceReader)({ provider: key, figure });
    const { source: rows, figure: values } = (0, engine_source_reads_js_1.engineSourceReader)(key);
    strict_1.default.deepEqual([rows, values], [source, figure]);
    strict_1.default.throws(() => (0, engine_source_reads_js_1.registerEngineSourceReader)({ provider: key, source }), /registered twice/u);
});
(0, node_test_1.test)('a source or a column that has gone leaves its own list idle, never the design refused', () => {
    const list = {
        schemaVersion: 'v6',
        source: { sourceId: source.sourceId },
        pageSize: 25,
        defaultSort: [],
        filters: [],
        views: [],
        columns: [
            {
                columnId: 'acme.test:column.day',
                field: 'acme.test:column.day',
                label: 'Day',
                priority: 0,
                role: 'title',
                format: 'date',
            },
            {
                columnId: 'acme.test:column.was_there',
                field: 'acme.test:column.was_there',
                label: 'Heat',
                priority: 1,
                sortable: true,
            },
        ],
    };
    // The design is asked by itself; what is declared today is asked when it is
    // read, and only what can still be filled is shown.
    strict_1.default.equal((0, source_list_js_1.sourceListProblem)(list), null);
    strict_1.default.deepEqual((0, source_list_js_1.idleColumns)(list, source.columns), [
        'acme.test:column.was_there',
    ]);
    strict_1.default.deepEqual((0, source_list_js_1.idleColumns)(list, []), [
        'acme.test:column.day',
        'acme.test:column.was_there',
    ]);
    const wrong = structuredClone(list);
    delete wrong.columns[0].format;
    strict_1.default.deepEqual((0, source_list_js_1.idleColumns)(wrong, source.columns), [
        'acme.test:column.day',
        'acme.test:column.was_there',
    ]);
    const untitled = structuredClone(list);
    untitled.columns[0].role = 'value';
    strict_1.default.match((0, source_list_js_1.sourceListProblem)(untitled).rule, /one column that names its rows/u);
});
(0, node_test_1.test)('a source that grows for good goes back so many days, by a day it has', () => {
    const problemsWith = (days, most, columnId) => (0, engine_sources_js_1.engineCatalogue)({
        sources: [{ ...source, reaches: { column: { columnId }, days, most } }],
    }).problems.length;
    const day = 'acme.test:column.day';
    strict_1.default.equal(problemsWith(92, 3_660, day), 0);
    for (const [days, most] of [
        [0, 92],
        [93, 92],
        [92, 3_661],
        [1.5, 92],
    ])
        strict_1.default.equal(problemsWith(days, most, day), 1);
    strict_1.default.equal(problemsWith(92, 92, 'acme.test:column.kiln'), 1);
    strict_1.default.equal(problemsWith(92, 92, 'acme.test:column.gone'), 1);
});
