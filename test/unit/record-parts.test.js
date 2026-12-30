"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RECORD-PARTS-1: a part of a record page that an engine fills and the company
 * names, narrows, places and takes off. The record type and the engine here are
 * made up: nothing in the code names either.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const costing_js_1 = require("../../apps/web/src/engine-answers/costing.js");
const time_js_1 = require("../../apps/web/src/engine-answers/time.js");
const custody_js_1 = require("../../apps/web/src/engine-answers/custody.js");
const due_js_1 = require("../../apps/web/src/engine-answers/due.js");
const supply_js_1 = require("../../apps/web/src/engine-answers/supply.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const ordered_for_source_js_1 = require("../../packages/canonical-model/src/ordered-for-source.js");
const engine_source_shape_js_1 = require("../../packages/canonical-model/src/engine-source-shape.js");
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const known_for_page_js_1 = require("../../packages/customization/src/known-for-page.js");
const layout_revision_js_1 = require("../../packages/customization/src/layout-revision.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const layout_admission_js_1 = require("../../packages/postgres-provider/src/layout-admission.js");
const fill_form_fixture_js_1 = require("../helpers/fill-form-fixture.js");
const PAGE = 'northstar.app:surface.custom_site_visit_detail';
const TIDES = 'test.tides:source.tides';
const HIGH = 'test.tides:column.high';
const LOW = 'test.tides:column.low';
let asked = 0;
let running = true;
let tideLabel = 'Tides';
(0, index_js_1.registerEngineSourceProvider)({
    provider: 'test.tides',
    sources: (revision) => {
        asked += 1;
        return running
            ? (0, engine_source_shape_js_1.sourceOfOneRecord)(revision, {
                sourceId: TIDES,
                label: tideLabel,
                row: 'One tide at the site.',
                columns: [
                    { columnId: HIGH, label: 'High water' },
                    { columnId: LOW, label: 'Low water' },
                ],
                typeIds: [fill_form_fixture_js_1.VISIT],
            })
            : [];
    },
});
const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** The design after these changes, without compiling it. */
const designed = (patches = []) => {
    const result = (0, index_js_2.applyCustomizationPatches)(base, [...fill_form_fixture_js_1.visitPatches, ...patches].map((patch) => index_js_2.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
};
const authored = designed();
const targetIn = (definition) => {
    const target = (0, fill_form_fixture_js_1.layoutOf)(definition, PAGE, 'detail');
    return {
        ...target,
        known: (0, known_for_page_js_1.knownForPages)(definition)(definition.surfaces.find((one) => one.surfaceId === PAGE)),
    };
};
const tides = (columns = [{ columnId: LOW, label: 'Ebb' }, { columnId: HIGH }]) => ({
    source: TIDES,
    show: 'table',
    columns,
});
/** The design after these commands, each on the page the one before left. */
const arranged = (...commands) => {
    const patches = [];
    let built = authored;
    for (const command of commands) {
        const target = targetIn(built);
        patches.push((0, index_js_2.layoutCommand)(target, command(target)));
        built = designed(patches);
    }
    return built;
};
const bodyOf = (definition) => (0, fill_form_fixture_js_1.layoutOf)(definition, PAGE, 'detail').body;
(0, node_test_1.default)('a company adds a part of an engine nobody named, narrows it, moves it and takes it off', () => {
    const added = arranged(() => ({
        action: 'addPart',
        part: { label: 'Water at the site', entries: [tides()] },
    }));
    const [part] = bodyOf(added).parts;
    strict_1.default.equal(part.label.text, 'Water at the site');
    strict_1.default.equal(bodyOf(added).order.at(-1), part.id);
    const add = () => ({
        action: 'addPart',
        part: { label: 'Water at the site', entries: [tides()] },
    });
    const member = (target) => target.body.parts[0].id;
    const moved = arranged(add, (target) => ({ action: 'up', member: member(target) }), (target) => ({ action: 'rename', member: member(target), label: 'Tide' }), (target) => ({
        action: 'changePart',
        member: member(target),
        part: { entries: [{ ...tides(), columns: [{ columnId: HIGH }] }] },
    }));
    const body = bodyOf(moved);
    strict_1.default.equal(body.order.at(-2), body.parts[0].id);
    strict_1.default.equal(body.parts[0].label.text, 'Tide');
    strict_1.default.deepEqual(body.parts[0].entries[0].columns, [{ columnId: HIGH }]);
    const off = bodyOf(arranged(add, (target) => ({
        action: 'removePart',
        member: member(target),
    })));
    // Off for good: an arranged page shows what stands on it and no default.
    strict_1.default.deepEqual(off.parts, []);
});
(0, node_test_1.default)('a design without a part keeps its bytes, and an older reader refuses one with it', () => {
    const plain = bodyOf(authored);
    strict_1.default.ok(!('parts' in plain));
    // A change of a section writes no part.
    const section = plain.order[0];
    const renamed = bodyOf(arranged(() => ({ action: 'rename', member: section, label: 'Visit' })));
    strict_1.default.ok(!('parts' in renamed));
    const { surfaces } = arranged(() => ({
        action: 'addPart',
        part: { entries: [tides()] },
    }));
    strict_1.default.match((0, layout_admission_js_1.layoutBindingsProblem)({ surfaces }, index_js_1.LAYOUT_PARTS_SURFACE_READER - 1, {}, {}), /reader floor/u);
});
(0, node_test_1.default)('an engine that is turned off leaves its part idle and stops no later change', () => {
    const add = () => ({ action: 'addPart', part: { entries: [tides()] } });
    const definition = arranged(add);
    running = false;
    try {
        const target = targetIn(definition);
        strict_1.default.deepEqual(target.known.sources.filter(({ sourceId }) => sourceId === TIDES), []);
        const section = target.body.order[0];
        const next = (0, index_js_2.layoutCommand)(target, {
            action: 'rename',
            member: section,
            label: 'Visit',
        });
        strict_1.default.equal(next.edits.length, 1);
        strict_1.default.match((0, layout_revision_js_1.partInWords)(target.body.parts[0], definition), /something no longer known/u);
    }
    finally {
        running = true;
    }
});
/** A page of these defaults, before or after its company arranged fields. */
const showing = (composed) => ({
    ...targetIn(authored),
    composed,
    known: {
        sources: index_js_1.DEFAULT_RECORD_PARTS.flatMap(({ entries, title }) => entries.map(({ source, columns }) => ({
            sourceId: source,
            label: title,
            row: 'One row.',
            columns: columns.map(({ columnId }) => ({
                columnId,
                label: columnId,
            })),
        }))),
        values: [],
    },
});
const DUE = 'default/northstar.service:source.due';
const CHANGES = 'default/northstar.history:source.changes';
(0, node_test_1.default)('the first change of a part writes exactly what the page showed, and moves nothing else', () => {
    for (const composed of [true, false]) {
        const target = showing(composed);
        const before = (0, layout_revision_js_1.shownPage)(target);
        const patch = (0, index_js_2.layoutCommand)(target, {
            action: 'rename',
            member: CHANGES,
            label: 'History',
        });
        const after = bodyOf(designed([patch]));
        const title = (id) => before.defaults.get(id)?.title ??
            after.parts.find((part) => part.id === id)?.label.text ??
            id;
        strict_1.default.deepEqual(after.order.map(title), before.order.map((id) => (id === CHANGES ? 'History' : title(id))), 'the first change moved, added or dropped a part');
        strict_1.default.equal(after.parts.some((part) => part.label.text === 'Who has it now'), composed, 'a page of fields alone gets a part it never showed');
    }
});
(0, node_test_1.default)('every part that stands on a page nobody arranged names an engine there is', () => {
    const engines = new Set((0, engine_sources_js_1.engineProviderKeys)());
    for (const { entries } of index_js_1.DEFAULT_RECORD_PARTS)
        for (const { source, columns } of entries) {
            const provider = source.split(':')[0];
            strict_1.default.ok(engines.has(provider), source);
            for (const { columnId } of columns)
                strict_1.default.equal(columnId.split(':')[0], provider, columnId);
        }
});
(0, node_test_1.default)('an arranged page never changes by itself: an engine turned on later is offered, not shown', () => {
    const target = showing(true);
    const patch = (0, index_js_2.layoutCommand)(target, { action: 'removePart', member: DUE });
    const { parts } = bodyOf(designed([patch]));
    strict_1.default.ok(parts.every((part) => part.label.text !== 'Due'));
    strict_1.default.deepEqual((0, index_js_1.defaultPartsFor)({ parts, composed: true }), []);
    // Nor when the last part is gone.
    strict_1.default.deepEqual((0, index_js_1.defaultPartsFor)({ parts: [], composed: true }), []);
    strict_1.default.ok((0, index_js_1.defaultPartsFor)({ composed: true }).length > 0);
});
(0, node_test_1.default)('whoever approves reads the parts, and on which arranged page a new engine is not seen', () => {
    const said = (from, to) => (0, index_js_2.renderReleaseDiff)({
        diff: {
            changes: [
                {
                    constructKind: 'surfaceDefinition',
                    changeKind: 'changed',
                    subjectId: PAGE,
                },
            ],
        },
        from: from,
        to: to,
        storage: [],
    }).lines.join('\n');
    const add = () => ({
        action: 'addPart',
        part: { label: 'Water', entries: [tides()] },
    });
    strict_1.default.match(said(authored, arranged(add)), /Now .*Notices with a button of their own → Pictures, files and inquiries → Water \(what the system knows: Tides as a table: Ebb, High water\)/u);
    const empty = arranged(add, (target) => ({
        action: 'removePart',
        member: target.body.parts[0].id,
    }));
    // The changes of a visit are kept from now on; its page is arranged.
    const later = (0, index_js_2.applyCustomizationPatches)(empty, [
        index_js_2.CustomizationPatchSchema.parse({
            kind: 'declareChangeHistory',
            entity: fill_form_fixture_js_1.VISIT,
            show: true,
        }),
    ]);
    strict_1.default.ok(later.status === 'applied');
    strict_1.default.match(said(empty, later.authored), /is arranged by your company and does not change by itself: “Changes” can be shown there now, and is not on it until somebody adds it in Customize\./u);
});
(0, node_test_1.default)('what is not offered for the record is refused, and the assistant says the same member', () => {
    const target = targetIn(authored);
    const add = (part) => () => (0, index_js_2.layoutCommand)(target, { action: 'addPart', part });
    strict_1.default.throws(add({ entries: [{ ...tides(), source: 'test.tides:source.moon' }] }), /something the system knows/u);
    strict_1.default.throws(add({
        entries: [{ ...tides(), columns: [{ columnId: 'test.tides:column.x' }] }],
    }), /columns that Tides has/u);
    strict_1.default.throws(add({
        entries: [tides()],
        when: {
            kind: 'required',
            schemaVersion: 'v6',
            operand: {
                kind: 'field',
                schemaVersion: 'v6',
                fieldId: 'x.y:field.z',
                select: 'value',
            },
        },
    }), /nothing by that name to go by/u);
    strict_1.default.throws(add({ entries: [] }), /at least one column/u);
    const layoutEdit = { action: 'addPart', part: { entries: [tides()] } };
    strict_1.default.ok(ai_draft_kinds_js_1.DRAFTER_SELECTION_SCHEMAS.addLayoutRevision.safeParse({
        kind: 'addLayoutRevision',
        surface: PAGE,
        mode: 'detail',
        layoutEdit,
    }).success);
    strict_1.default.match((0, layout_revision_js_1.knownPartLines)(target).join('\n'), /may show test\.tides:source\.tides "Tides"/u);
});
(0, node_test_1.default)('the catalogue is asked once for a design, however many pages it has', () => {
    const definition = authored;
    asked = 0;
    const { layouts } = (0, index_js_2.customizationTargets)(definition);
    strict_1.default.ok(layouts.filter((one) => one.known).length > 3);
    strict_1.default.equal(asked, 1);
    // Applying a change asks nothing at all.
    const patch = (0, index_js_2.layoutCommand)(targetIn(authored), {
        action: 'addPart',
        part: { entries: [tides()] },
    });
    asked = 0;
    strict_1.default.equal((0, index_js_1.layoutDigest)(bodyOf(designed([patch]))), patch.resultLayoutDigest);
    strict_1.default.equal(asked, 0);
});
const STAGE = 'x.y:derived_state_field.machine.job';
const LEFT = 'x.y:field.left';
const CODE = 'x.y:field.currency';
const DUE_DAY = 'x.y:field.due';
const field = (fieldId) => ({ kind: 'field', schemaVersion: 'v6', fieldId, select: 'value' });
const isStage = (stage) => ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: field(STAGE),
    right: {
        kind: 'literal',
        schemaVersion: 'v6',
        scalar: { kind: 'text', value: stage },
    },
});
const recordOf = (stage, values = {}, withheld = []) => ({
    values: { [STAGE]: stage, ...values },
    withheld: new Set(withheld),
    kindOf: (fieldId) => ({ [STAGE]: 'choice', [LEFT]: 'money', [DUE_DAY]: 'moment' })[fieldId],
    today: '2026-06-30',
    dayOf: (moment) => moment.slice(0, 10),
});
const context = (known, shows = new Map()) => ({
    data: { status: 'READY', records: [], known, shows },
    surfaces: [],
    view: {},
});
const text = (html) => html
    .replaceAll(/<[^>]*>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();
(0, node_test_1.default)('a rental order with two units still out shows two rows under the company’s own title', () => {
    const line = (name, since) => ({
        other: { entityId: 'x:entity.unit', recordId: name, name },
        clock: false,
        forgotten: false,
        since,
        until: '2026-07-10 17:00',
    });
    const known = (0, custody_js_1.custodyAnswers)({
        who: [],
        has: [
            line('Tent 4', '2026-07-01 09:00'),
            line('Heater 2', '2026-07-02 09:00'),
        ],
        waiting: 0,
    });
    const part = {
        id: 'part/7f2ba6a0-3f1e-4d0f-9a3a-0a1b2c3d4e5f',
        label: { schemaVersion: 'v6', text: 'Still with the customer' },
        entries: [
            {
                source: 'northstar.custody:source.still_has',
                show: 'table',
                columns: [
                    { columnId: 'northstar.custody:column.held', label: 'Unit' },
                    { columnId: 'northstar.custody:column.since' },
                ],
            },
        ],
        when: { where: isStage('x:state.out') },
    };
    const at = (stage) => (0, component_registry_js_1.renderPlacedPart)(context(known, new Map([[part.id, (0, index_js_1.partShows)(part, recordOf(stage))]])), part);
    strict_1.default.equal(text(at('x:state.out')), 'Still with the customer Unit Since Tent 4 2026-07-01 09:00 Heater 2 2026-07-02 09:00');
    strict_1.default.equal(at('x:state.closed'), '');
    // Nothing out: the part is not there at all.
    strict_1.default.equal((0, component_registry_js_1.renderPlacedPart)(context([]), { ...part, when: undefined }), '');
});
(0, node_test_1.default)('a made-up engine answers through the shared reading half, and a page draws it by its source alone', async () => {
    let told = () => Promise.resolve([
        {
            source: TIDES,
            columns: [
                { columnId: HIGH, label: 'High water' },
                { columnId: LOW, label: 'Low water' },
            ],
            rows: [
                {
                    rowId: '1',
                    cells: { [HIGH]: { text: '06:10' }, [LOW]: { text: '12:25' } },
                },
            ],
            say: [],
        },
    ]);
    (0, engine_source_reads_js_1.registerEngineSourceReader)({
        provider: 'test.tides',
        recordSources: [TIDES],
        record: () => told(),
    });
    const page = async (placed = true) => text((0, component_registry_js_1.renderKnownPart)(context(await (0, engine_source_reads_js_1.answersOfRecord)({}, new Set([TIDES]))), 'Water', [tides()], 'p', placed));
    strict_1.default.equal(await page(), 'Water Ebb High water 12:25 06:10');
    strict_1.default.deepEqual(await (0, engine_source_reads_js_1.answersOfRecord)({}, new Set()), []);
    // A right that is missing and a read that failed never look like nothing.
    told = () => Promise.reject(new Error('no'));
    const unread = 'Water This could not be read just now. Open the page again.';
    strict_1.default.equal(await page(), unread);
    strict_1.default.equal(await page(false), unread);
    told = () => Promise.resolve([
        { source: TIDES, state: 'withheld', columns: [], rows: [], say: [] },
    ]);
    strict_1.default.equal(await page(), 'Water Not shown to you.');
    strict_1.default.equal(await page(false), '');
});
(0, node_test_1.default)('narrowing a part hides no notice, and what is withheld stays withheld', () => {
    const render = (answer, column) => text((0, component_registry_js_1.renderKnownPart)(context([answer]), 'Part', [
        {
            source: answer.source,
            show: 'table',
            columns: [{ columnId: column }],
        },
    ], 'p'));
    const due = (0, due_js_1.dueAnswer)({
        kind: 'due',
        today: '2026-07-01',
        rows: [],
        more: 0,
        withheld: 2,
    }, 'r');
    strict_1.default.match(render(due, 'northstar.service:column.status'), /2 other kinds of due work are not shown/u);
    const supply = (0, supply_js_1.orderedForAnswer)({
        orderEntityId: 'x:entity.order',
        offered: false,
        status: 'withheld',
    }, { entityId: 'x:entity.job', recordId: 'r' });
    strict_1.default.equal(render(supply, 'northstar.supply:column.order'), 'Part Not shown to you.');
});
(0, node_test_1.default)('a part shows by the one language of conditions: a stage, an amount in its currency, the company’s day', () => {
    const amount = (currency) => ({
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'greaterThan',
        left: field(LEFT),
        right: {
            kind: 'literal',
            schemaVersion: 'v6',
            scalar: {
                kind: 'decimal',
                value: '0',
                precision: 38,
                scale: 18,
                currency,
                unit: null,
            },
        },
    });
    const late = {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'lessThan',
        left: field(DUE_DAY),
        right: { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 },
    };
    const owed = {
        when: {
            where: {
                kind: 'all',
                schemaVersion: 'v6',
                terms: [isStage('x:state.done'), amount('CAD'), late],
            },
            currencies: [{ of: LEFT, by: CODE }],
        },
    };
    const values = {
        [LEFT]: '80.00',
        [CODE]: 'CAD',
        [DUE_DAY]: '2026-06-29T22:00:00.000Z',
    };
    strict_1.default.equal((0, index_js_1.partShows)(owed, recordOf('x:state.done', values)), 'yes');
    strict_1.default.equal((0, index_js_1.partShows)(owed, recordOf('x:state.open', values)), 'no');
    for (const other of [
        { [LEFT]: '0.00' },
        { [CODE]: 'EUR' },
        { [DUE_DAY]: '2026-06-30T00:00:00.000Z' },
        { [DUE_DAY]: null },
    ])
        strict_1.default.equal((0, index_js_1.partShows)(owed, recordOf('x:state.done', { ...values, ...other })), 'no', JSON.stringify(other));
    // Who may not see the amount is told that, whatever the amount is.
    for (const left of ['80.00', '0.00'])
        strict_1.default.equal((0, index_js_1.partShows)(owed, recordOf('x:state.done', { ...values, [LEFT]: left }, [LEFT])), 'withheld');
});
(0, node_test_1.default)('the page offers its own facts and the rows that link to it, by the same names everywhere', () => {
    const { sources, values } = targetIn(authored).known;
    const facts = sources.find(({ sourceId }) => sourceId === 'page:facts');
    strict_1.default.ok(facts.columns.length > 1);
    strict_1.default.ok(values.length > 0);
    const patches = () => ({
        action: 'addPart',
        part: {
            label: 'In short',
            entries: [
                {
                    source: 'page:facts',
                    show: 'figures',
                    columns: [{ columnId: facts.columns[0].columnId }],
                },
                tides(),
            ],
        },
    });
    strict_1.default.match((0, layout_revision_js_1.partInWords)(bodyOf(arranged(patches)).parts.at(-1), arranged(patches)), new RegExp(`^In short \\(what the system knows: Facts of this record as figures: ${facts.columns[0].label}; Tides as a table`, 'u'));
    // Every offered list of rows names a link and the list it is read by.
    const types = (0, known_for_page_js_1.knownForPages)(authored);
    const linked = authored.surfaces
        .filter(({ surfaceRole }) => surfaceRole === 'record')
        .flatMap((surface) => types(surface).sources)
        .filter(({ sourceId }) => /^page:(?:lines|linked)/u.test(sourceId));
    strict_1.default.ok(linked.length > 5);
    for (const { sourceId, columns } of linked) {
        strict_1.default.ok((0, index_js_1.pageRowsOf)(sourceId), sourceId);
        strict_1.default.ok(columns.length > 0);
    }
});
(0, node_test_1.default)('the links under an entry are the company’s: its words, its order, or none', () => {
    const [add, order] = [ordered_for_source_js_1.ADD_TO_DRAFT_WAY, ordered_for_source_js_1.ORDER_WAY];
    const page = {
        surfaceId: PAGE,
        dataSourceQueryId: 'northstar.app:query.custom_site_visit_get',
        lifecycle: 'active',
    };
    const at = {
        data: {
            status: 'READY',
            records: [{ recordId: 'r', archived: false }],
            known: [
                {
                    source: TIDES,
                    columns: [],
                    rows: [],
                    say: ['Two tides.'],
                    ways: [
                        { wayId: order, label: 'Order for this', opens: 'thisPage' },
                        {
                            wayId: add,
                            label: 'Draft 1',
                            before: 'Or add it to a draft',
                            opens: 'thisPage',
                        },
                        { wayId: add, label: 'Draft 2', opens: 'thisPage' },
                    ],
                },
            ],
        },
        surface: page,
        surfaces: [page],
        view: {},
    };
    const drawn = (ways) => text((0, component_registry_js_1.renderKnownPart)(at, 'Water', [{ ...tides(), ...(ways && { ways }) }], 'p', true));
    strict_1.default.equal(drawn(), 'Water Two tides. Order for this Or add it to a draft: Draft 1 Draft 2');
    strict_1.default.equal(drawn([
        { wayId: add, label: 'Put it with' },
        { wayId: order, label: 'Buy' },
    ]), 'Water Two tides. Put it with: Draft 1 Draft 2 Buy');
    strict_1.default.equal(drawn([]), 'Water Two tides.');
});
(0, node_test_1.default)('a page whose fields nobody arranges takes parts and their place, and its fields stay', () => {
    const definition = authored;
    const target = (0, index_js_2.customizationTargets)(definition).layouts.find(({ closed, known }) => closed && known.sources.length > 0);
    const surface = target.body.surfaceId;
    const { sections } = target.body;
    const facts = target.known.sources[0];
    const patch = (0, index_js_2.layoutCommand)(target, {
        action: 'addPart',
        part: {
            label: 'In short',
            entries: [
                {
                    source: facts.sourceId,
                    show: 'figures',
                    columns: [{ columnId: facts.columns[0].columnId }],
                },
            ],
        },
    });
    const built = designed([patch]);
    const { body } = (0, fill_form_fixture_js_1.layoutOf)(built, surface, 'detail');
    strict_1.default.equal(body.parts.at(-1).label.text, 'In short');
    strict_1.default.deepEqual(body.sections, sections);
    // Its place may change; a section, a field and their names may not.
    const again = (0, fill_form_fixture_js_1.layoutOf)(built, surface, 'detail');
    designed([
        patch,
        (0, index_js_2.layoutCommand)(again, { action: 'up', member: body.parts.at(-1).id }),
    ]);
    const refused = (0, index_js_2.applyCustomizationPatches)(built, [
        index_js_2.CustomizationPatchSchema.parse((0, index_js_2.layoutCommand)(again, {
            action: 'rename',
            member: sections[0].id,
            label: 'Mine',
        })),
    ]);
    strict_1.default.ok(refused.status !== 'applied');
    strict_1.default.match(JSON.stringify(refused), /fields of this page stay as they are/u);
});
(0, node_test_1.default)('a warning no press says yet is named and moved, and never taken off or hidden', () => {
    const why = 'It stays: nothing else tells it.';
    const target = targetIn(authored);
    const known = {
        ...target.known,
        sources: target.known.sources.map((one) => one.sourceId === TIDES ? { ...one, stays: why } : one),
    };
    const add = () => ({
        action: 'addPart',
        part: { label: 'Water', entries: [tides()] },
    });
    const at = { ...targetIn(arranged(add)), known };
    const member = at.body.parts[0].id;
    const [value] = at.known.values;
    for (const command of [
        { action: 'removePart' },
        {
            action: 'changePart',
            part: {
                when: {
                    kind: 'required',
                    schemaVersion: 'v6',
                    operand: value.operand,
                },
            },
        },
    ])
        strict_1.default.throws(() => (0, index_js_2.layoutCommand)(at, { ...command, member }), new RegExp(why, 'u'), command.action);
    (0, index_js_2.layoutCommand)(at, { action: 'rename', member, label: 'Tide' });
    (0, index_js_2.layoutCommand)(at, { action: 'up', member });
});
(0, node_test_1.default)('the page of a line can be arranged', () => {
    const definition = authored;
    const lines = new Set(definition.relations
        .filter(({ ownership }) => ownership === 'parentScopedChild')
        .map(({ sourceEntity }) => sourceEntity.targetId));
    const ofLine = (0, index_js_2.customizationTargets)(definition).layouts.filter(({ body }) => {
        const page = definition.surfaces.find((one) => one.surfaceId === body.surfaceId);
        const query = definition.queries.find(({ queryId }) => queryId === page.dataSource.targetId);
        return body.mode === 'detail' && lines.has(query.sourceEntity.targetId);
    });
    strict_1.default.ok(ofLine.length > 0);
    strict_1.default.ok(ofLine.every(({ closed }) => closed));
});
(0, node_test_1.default)('by hand: parts 120.00 and time 80.00 of a repair invoiced at 150.00 leave -50.00; who may not see amounts sees the hours and never 0.00', () => {
    const posted = {
        status: 'available',
        cutover: '2026-01-01T00:00:00Z',
        months: [],
        totals: [
            { currency: 'CAD', revenue: '0.00', cost: '120.00', margin: '-120.00' },
        ],
    };
    const labour = {
        status: 'shown',
        entries: 1,
        missing: 0,
        running: 0,
        totals: [{ currency: 'CAD', amount: '80.00', entries: 1 }],
    };
    const invoiced = {
        status: 'ready',
        totals: [
            {
                currency: 'CAD',
                invoiced: '150.00',
                draft: '0.00',
                credited: '0.00',
                booked: '0.00',
            },
        ],
        invoices: [],
    };
    const costs = (record, sent) => (0, costing_js_1.costAnswers)({
        record,
        invoiced: sent,
        typeLabel: () => 'Invoice',
        linkLabel: () => undefined,
        ownLabel: 'Repair',
    });
    const time = (0, time_js_1.timeAnswers)([
        {
            entryId: 'e1',
            personName: 'Ben Okafor',
            workDay: '2026-06-30',
            startedAt: '2026-06-30T08:00:00Z',
            endedAt: '2026-06-30T10:00:00Z',
            zone: 'UTC',
            seconds: 7_200,
            state: 'closed',
            marks: [],
            note: null,
        },
    ]);
    /** The company's own small part: hours, and the result alone. */
    const page = (known) => text((0, component_registry_js_1.renderKnownPart)(context(known), 'How did it go', [
        {
            source: 'northstar.time:source.entries',
            show: 'table',
            columns: [
                { columnId: 'northstar.time:column.who' },
                { columnId: 'northstar.time:column.hours' },
            ],
        },
        {
            source: 'northstar.costing:source.result',
            show: 'figures',
            columns: [
                { columnId: 'northstar.costing:column.margin', label: 'Result' },
            ],
        },
    ], 'p', true));
    strict_1.default.match(page([
        ...time,
        ...costs({ costObjectProfitAndLoss: posted, labourCost: labour }, invoiced),
    ]), /^How did it go Who Hours Ben Okafor 2\.00 h .*Result CAD -50\.00/u);
    const technician = page([
        ...time,
        ...costs({
            costObjectProfitAndLoss: { status: 'withheld' },
            labourCost: { status: 'withheld' },
        }, { status: 'withheld' }),
    ]);
    strict_1.default.match(technician, /Ben Okafor 2\.00 h .*not shown to you/u);
    strict_1.default.doesNotMatch(technician, /0\.00 |CAD|50|120|80\.00|150/u);
});
(0, node_test_1.default)('a stored change is applied from its own bytes: a later word, column or engine of ours changes nothing of it', () => {
    // As the first release of parts wrote it: arranged, a part added, renamed,
    // moved, and a member that a later release draws no more.
    const stored = [];
    let built = authored;
    for (const command of [
        () => ({
            action: 'addPart',
            part: { label: 'Water', entries: [tides()] },
        }),
        (target) => ({
            action: 'up',
            member: target.body.parts[0].id,
        }),
        (target) => ({
            action: 'rename',
            member: target.body.parts[0].id,
            label: 'Tide',
        }),
        () => ({ action: 'down', member: 'page/notices' }),
    ]) {
        stored.push((0, index_js_2.layoutCommand)(targetIn(built), command(targetIn(built))));
        built = designed(stored);
    }
    const bytes = JSON.stringify(stored);
    const before = (0, index_js_1.layoutDigest)(bodyOf(built));
    const replayed = () => (0, index_js_1.layoutDigest)(bodyOf(designed(JSON.parse(bytes))));
    strict_1.default.equal(replayed(), before);
    // The engine is gone, has another label, or has a column more.
    const kept = { label: tideLabel, running };
    try {
        tideLabel = 'Tides, as we call them now';
        strict_1.default.equal(replayed(), before, 'a word of ours stops a stored change');
        running = false;
        strict_1.default.equal(replayed(), before, 'an engine that is gone stops it');
    }
    finally {
        ({ label: tideLabel, running } = kept);
    }
    // Which hand-made members the page had is in the change, not in the code.
    const [first] = JSON.parse(bytes);
    strict_1.default.deepEqual(first.edits.find(({ kind }) => kind === 'arrangeParts').members, ['page/notices', 'page/files']);
    strict_1.default.doesNotMatch(bytes, /Notices with a button|Pictures, files/u);
});
(0, node_test_1.default)('a button placed in a part shows whenever the part shows, also while the part has nothing to say', () => {
    const part = {
        id: 'part/7f2ba6a0-3f1e-4d0f-9a3a-0a1b2c3d4e5f',
        label: { schemaVersion: 'v6', text: 'Water' },
        entries: [tides()],
        when: { where: isStage('x:state.out') },
    };
    const page = (shows, withButton) => {
        const at = context([], new Map([[part.id, shows]]));
        return text((0, component_registry_js_1.renderPlacedPart)({
            ...at,
            data: {
                ...at.data,
                partButtons: {
                    url: '/',
                    buttons: withButton
                        ? [
                            {
                                actionId: 'x:action.gate',
                                label: 'Open the gate',
                                place: 'part',
                                part: part.id,
                            },
                        ]
                        : [],
                },
            },
        }, part));
    };
    strict_1.default.equal(page('yes', true), 'Water Open the gate');
    strict_1.default.equal(page('yes', false), '');
    strict_1.default.equal(page('no', true), '');
});
(0, node_test_1.default)('who approves that a part is taken off reads which button goes with it', () => {
    const on = arranged(() => ({
        action: 'addPart',
        part: { label: 'Water', entries: [tides()] },
    }));
    const [{ id: member }] = bodyOf(on).parts;
    // Only what the words read of a button.
    const withButton = (definition) => ({
        ...definition,
        surfaces: definition.surfaces.map((surface) => surface.surfaceId === PAGE
            ? {
                ...surface,
                popupActions: [
                    {
                        actionId: 'a',
                        revisionId: 'r',
                        status: 'active',
                        label: { schemaVersion: 'v6', text: 'Open the gate' },
                        target: { kind: 'engineAction', action: 'giveNumbers' },
                        part: member,
                    },
                ],
            }
            : surface),
    });
    const after = (command) => {
        const result = (0, index_js_2.applyCustomizationPatches)(on, [(0, index_js_2.layoutCommand)(targetIn(on), command)]);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        return JSON.stringify((0, index_js_2.renderReleaseDiff)({
            diff: {
                changes: [
                    {
                        constructKind: 'surfaceDefinition',
                        changeKind: 'changed',
                        subjectId: PAGE,
                    },
                ],
            },
            from: withButton(on),
            to: withButton(result.authored),
            storage: [],
        }));
    };
    const goes = /The button \\"Open the gate\\" stands in \\"Water\\", which is taken off/u;
    strict_1.default.match(after({ action: 'removePart', member }), goes);
    strict_1.default.doesNotMatch(after({ action: 'rename', member, label: 'Tide' }), goes);
});
