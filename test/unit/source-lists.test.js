"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SMART-LIST-1, RULE ZERO 11: a list whose rows an engine gives, made and
 * changed in Customize. The engine is one only this test registers, over record
 * types the test makes up; every step here is an ordinary change.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const staff_review_kinds_js_1 = require("../../packages/postgres-provider/src/staff-review-kinds.js");
const node_test_1 = __importDefault(require("node:test"));
const pick_list_read_js_1 = require("../../packages/postgres-provider/src/pick-list-read.js");
const engine_relation_sql_js_1 = require("../../packages/postgres-provider/src/engine-relation-sql.js");
const source_list_js_1 = require("../../packages/canonical-model/src/source-list.js");
const engine_list_js_1 = require("../../apps/web/src/engine-list.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const condition_draft_js_1 = require("../../packages/customization/src/condition-draft.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const money_out_engine_js_1 = require("../helpers/money-out-engine.js");
const surface_presentation_js_1 = require("../../packages/canonical-model/src/surface-presentation.js");
const presentation_revision_js_1 = require("../../packages/customization/src/presentation-revision.js");
const view_condition_fixture_js_1 = require("../helpers/view-condition-fixture.js");
const plain = (0, view_condition_fixture_js_1.authoredWith)(false);
const LIST = (0, view_condition_fixture_js_1.at)('surface.custom_money_out_list');
const value = (valueId) => ({ kind: 'engine', schemaVersion: 'v6', valueId });
const late = (0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.OUT.due), 'lessThan', (0, view_condition_fixture_js_1.today)()), (0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.OUT.left), 'greaterThan', (0, view_condition_fixture_js_1.number)('0', 'CAD')));
const COLUMNS = [money_out_engine_js_1.OUT.name, money_out_engine_js_1.OUT.due, money_out_engine_js_1.OUT.late, money_out_engine_js_1.OUT.left, money_out_engine_js_1.OUT.currency];
const made = {
    kind: 'saveListView',
    surface: money_out_engine_js_1.MONEY_OUT,
    listLabel: 'Money out',
    label: 'Late',
    columns: COLUMNS,
    sort: [{ column: money_out_engine_js_1.OUT.due, direction: 'ascending' }],
    filters: [],
    conditions: late,
    totals: [money_out_engine_js_1.OUT.left],
};
const again = (more) => ({ ...made, listLabel: undefined, ...more });
const applied = (base, ...changes) => {
    const result = (0, index_js_2.applyCustomizationPatches)(base, changes.map((change) => (0, line_host_fixture_js_1.patch)(JSON.parse(JSON.stringify(change)))));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
    return result.authored;
};
const refused = (base, change) => {
    const result = (0, index_js_2.applyCustomizationPatches)(base, [
        (0, line_host_fixture_js_1.patch)(JSON.parse(JSON.stringify(change))),
    ]);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
    return result.status === 'refused' ? result.message : '';
};
const listing = applied(plain, made);
const surfaceIn = (authored) => authored.surfaces.find(({ surfaceId }) => surfaceId === LIST);
const definition = (authored) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
const targetOf = (authored, surfaceId) => (0, index_js_2.customizationTargets)(definition(authored)).lists.find((one) => one.surfaceId === surfaceId);
const viewNamed = (authored, label) => surfaceIn(authored).list.views.find((view) => view.label === label);
(0, node_test_1.default)('a source is offered as a new list; one change makes the list with its first view', () => {
    const offer = targetOf(plain, money_out_engine_js_1.MONEY_OUT);
    strict_1.default.equal(offer.label, 'New list: Money still to come');
    strict_1.default.equal(offer.ofSource?.row, 'One bill or hire, with what is still to be paid.');
    strict_1.default.deepEqual(offer.savedView.columns.map(({ label, title, sortable, adds }) => [
        label,
        title,
        sortable,
        adds === true,
    ]), [
        ['Name', true, true, false],
        ['What it is', false, true, false],
        ['Due', false, true, false],
        ['Days late', false, true, false],
        ['Left', false, true, true],
        ['Currency', false, true, false],
        ['Asked for', false, true, false],
        // Known for the rows of one page only: shown, and nothing else.
        ['In words', false, false, false],
    ]);
    const surface = surfaceIn(listing);
    strict_1.default.equal(surface.label, 'Money out');
    strict_1.default.deepEqual(surface.list.source, { sourceId: money_out_engine_js_1.MONEY_OUT });
    strict_1.default.deepEqual(surface.list.views.map(({ label }) => label), ['Late']);
    strict_1.default.deepEqual(viewNamed(listing, 'Late').totals, [money_out_engine_js_1.OUT.left]);
    strict_1.default.deepEqual(viewNamed(listing, 'Late').conditions.currencies, [
        { of: money_out_engine_js_1.OUT.left, by: money_out_engine_js_1.OUT.currency },
    ]);
    // It compiles like any design, and only adds a page.
    const before = new Set(plain.surfaces.map((s) => s.surfaceId));
    strict_1.default.deepEqual(listing.surfaces
        .map((s) => s.surfaceId)
        .filter((id) => !before.has(id)), [LIST]);
    for (const key of [
        'entities',
        'fields',
        'permissions',
        'queries',
        'operations',
    ])
        strict_1.default.deepEqual(listing[key], plain[key], key);
    definition(listing);
});
(0, node_test_1.default)('the approver reads what one row is and what the view keeps', () => {
    const { text } = (0, render_js_1.renderReleaseDiff)({
        diff: {
            changes: [
                {
                    constructKind: 'surfaceDefinition',
                    changeKind: 'added',
                    subjectId: LIST,
                },
            ],
        },
        from: definition(plain),
        to: definition(listing),
        storage: [],
    });
    strict_1.default.match(text, /Money out/u);
    strict_1.default.match(text, /One bill or hire, with what is still to be paid\./u);
    strict_1.default.match(text, /It keeps only records where Due is before today and Left is more than CAD 0\./u);
    strict_1.default.match(text, /Adds up: Left\./u);
    strict_1.default.match(text, /gives nobody a right/u);
});
(0, node_test_1.default)('the form and the change say the same, also when a view is opened again', () => {
    const offer = targetOf(plain, money_out_engine_js_1.MONEY_OUT);
    const compared = offer.savedView.compared;
    const form = {
        kind: 'saveListView',
        surface: money_out_engine_js_1.MONEY_OUT,
        listLabel: 'Money out',
        label: 'Late',
        view_values: JSON.stringify(compared),
        view_match: 'all',
        view_sort_1: money_out_engine_js_1.OUT.due,
        view_sort_direction_1: 'ascending',
        view_total_4: 'on',
        // Its column is hidden, so it is not added up either.
        view_total_6: 'on',
        view_hide_6: 'on',
    };
    [...COLUMNS, money_out_engine_js_1.OUT.asked].forEach((columnId, at) => {
        form[`view_column_${String(at + 1)}`] = columnId;
        form[`view_position_${String(at + 1)}`] = String(at + 1);
    });
    const said = (0, condition_draft_js_1.rowsOfCondition)(late, compared);
    strict_1.default.deepEqual(said.rows.map(({ is, a, currency }) => [is, a, currency]), [
        ['beforeToday', '', ''],
        ['moreThan', '0', 'CAD'],
    ]);
    said.rows.forEach((row, at) => {
        for (const [part, typed] of Object.entries(row))
            form[`view_test_${String(at + 1)}_${part}`] = typed;
    });
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)(form), made);
    // What no rows say is kept and not lost.
    const deep = (0, view_condition_fixture_js_1.any)(late, (0, view_condition_fixture_js_1.empty)(value(money_out_engine_js_1.OUT.due)));
    strict_1.default.equal((0, condition_draft_js_1.rowsOfCondition)(deep, compared), null);
    strict_1.default.deepEqual((0, customize_screen_js_1.patchFromForm)({
        kind: 'saveListView',
        view_condition: JSON.stringify(deep),
    }).conditions, deep);
});
(0, node_test_1.default)('a view is changed and taken off; the list goes with its last one, and can be made again', () => {
    const viewId = viewNamed(listing, 'Late').viewId;
    const changed = applied(listing, again({
        surface: LIST,
        view: viewId,
        label: 'Overdue',
        columns: [money_out_engine_js_1.OUT.left, money_out_engine_js_1.OUT.name],
        sort: [],
        conditions: (0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.OUT.late), 'greaterThan', (0, view_condition_fixture_js_1.number)('30')),
        totals: undefined,
    }));
    const [only, ...more] = surfaceIn(changed).list.views;
    strict_1.default.deepEqual(more, []);
    strict_1.default.equal(only.viewId, viewId, 'the address of the view stays');
    strict_1.default.equal(only.label, 'Overdue');
    strict_1.default.deepEqual(only.layout.columns, [money_out_engine_js_1.OUT.left, money_out_engine_js_1.OUT.name]);
    strict_1.default.equal(only.totals, undefined);
    const two = applied(changed, again({ surface: LIST, label: 'Everything', conditions: undefined }));
    const off = applied(two, again({ surface: LIST, view: viewId, off: true }));
    strict_1.default.deepEqual(surfaceIn(off).list.views.map(({ label }) => label), ['Everything']);
    const gone = applied(off, again({
        surface: LIST,
        view: viewNamed(off, 'Everything').viewId,
        off: true,
    }));
    strict_1.default.equal(surfaceIn(gone).lifecycle, 'retired');
    definition(gone);
    strict_1.default.equal(targetOf(gone, LIST), undefined);
    strict_1.default.equal(surfaceIn(applied(gone, made)).lifecycle, undefined);
});
(0, node_test_1.default)('the company renames the list and its columns, orders and hides them', () => {
    const renamed = applied(listing, again({
        surface: LIST,
        view: viewNamed(listing, 'Late').viewId,
        listLabel: 'Who still owes us',
    }), {
        kind: 'arrangeLayout',
        surface: LIST,
        order: [money_out_engine_js_1.OUT.left, money_out_engine_js_1.OUT.name],
        hide: [money_out_engine_js_1.OUT.asked, money_out_engine_js_1.OUT.kind],
        relabel: [{ field: money_out_engine_js_1.OUT.left, label: 'To pay' }],
    });
    const surface = surfaceIn(renamed);
    strict_1.default.equal(surface.label, 'Who still owes us');
    strict_1.default.deepEqual([...surface.list.columns]
        .sort((a, b) => a.orderKey - b.orderKey)
        .map(({ label }) => label), ['To pay', 'Name', 'Due', 'Days late', 'Currency', 'In words']);
    strict_1.default.deepEqual(targetOf(renamed, LIST)
        .columns.filter(({ hidden }) => hidden)
        .map(({ label }) => label), ['What it is', 'Asked for']);
    definition(renamed);
    strict_1.default.match(refused(listing, {
        kind: 'arrangeLayout',
        surface: LIST,
        hide: [money_out_engine_js_1.OUT.due],
    }), /Keep the columns used by the "Late" view/u);
});
(0, node_test_1.default)('what cannot be is refused in words', () => {
    strict_1.default.equal(refused(listing, made), 'There is already a list called “Money out”. Choose another name.');
    strict_1.default.equal(refused(plain, { ...made, listLabel: 'Repair bill' }), 'There is already a list called “Repair bill”. Choose another name.');
    strict_1.default.equal(refused(plain, { ...made, surface: 'acme.moneyout:source.none' }), 'Choose an existing list.');
    strict_1.default.match(refused(plain, { ...made, columns: [money_out_engine_js_1.OUT.due] }), /keep its record title/u);
    strict_1.default.match(refused(plain, {
        ...made,
        columns: [...COLUMNS, money_out_engine_js_1.OUT.said],
        sort: [{ column: money_out_engine_js_1.OUT.said, direction: 'ascending' }],
    }), /supports sorting/u);
    strict_1.default.equal(refused(plain, { ...made, totals: [money_out_engine_js_1.OUT.late] }), 'Add up only columns this view shows and that can be added up.');
    strict_1.default.equal(refused(plain, {
        ...made,
        conditions: (0, view_condition_fixture_js_1.compare)(value(money_out_engine_js_1.OUT.left), 'greaterThan', (0, view_condition_fixture_js_1.number)('0')),
    }), 'Say in which currency Left is compared.');
    strict_1.default.match(refused(plain, { ...made, conditions: (0, view_condition_fixture_js_1.empty)(value(money_out_engine_js_1.OUT.said)) }), /has nothing by that name to go by/u);
    strict_1.default.match(refused(plain, {
        ...made,
        surface: (0, view_condition_fixture_js_1.at)('surface.custom_repair_bill_list'),
        columns: [(0, view_condition_fixture_js_1.at)('list_column.custom_repair_bill_list_name')],
        sort: [],
        conditions: undefined,
        totals: undefined,
    }), /has the name of its record type/u);
});
(0, node_test_1.default)('without its engine the design still stands: the list alone is idle', () => {
    // The hires go: the engine needs both types, so its source is not there.
    const without = structuredClone(listing);
    for (const row of without.entities)
        if (row.entityId === (0, view_condition_fixture_js_1.at)('entity.custom_machine_hire'))
            row.entityId = (0, view_condition_fixture_js_1.at)('entity.custom_machine_hire_gone');
    strict_1.default.equal((0, index_js_1.engineCatalogue)(without).sources.has(money_out_engine_js_1.MONEY_OUT), false);
    const target = (0, index_js_2.customizationTargets)(without).lists.find(({ surfaceId }) => surfaceId === LIST);
    strict_1.default.equal(target.savedView, undefined);
    strict_1.default.equal(target.ofSource.row, 'Nothing gives its rows any more.');
    strict_1.default.equal(target.views.length, 1, 'its views can still be taken off');
});
const source = (0, index_js_1.engineCatalogue)(plain).sources.get(money_out_engine_js_1.MONEY_OUT);
const record = (more) => ({
    archived: false,
    entityId: money_out_engine_js_1.MONEY_OUT,
    recordId: '1',
    revision: 1,
    values: {
        [money_out_engine_js_1.OUT.record]: `${(0, view_condition_fixture_js_1.at)('entity.custom_repair_bill')} 7d1f0000-0000-4000-8000-000000000001`,
        [money_out_engine_js_1.OUT.name]: 'Saw',
        [money_out_engine_js_1.OUT.kind]: money_out_engine_js_1.OUT_PARTS.bills,
        [money_out_engine_js_1.OUT.due]: '2026-06-29',
        [money_out_engine_js_1.OUT.late]: '1',
        [money_out_engine_js_1.OUT.left]: '1080.5',
        [money_out_engine_js_1.OUT.currency]: 'CAD',
        [money_out_engine_js_1.OUT.asked]: 'true',
        [money_out_engine_js_1.OUT.said]: null,
        ...more,
    },
});
(0, node_test_1.default)('every value is written by its declared kind, on the page and in a file', () => {
    const [row] = (0, engine_list_js_1.engineRowsWritten)(source.columns, [record({})]);
    strict_1.default.deepEqual([money_out_engine_js_1.OUT.kind, money_out_engine_js_1.OUT.due, money_out_engine_js_1.OUT.late, money_out_engine_js_1.OUT.left, money_out_engine_js_1.OUT.asked, money_out_engine_js_1.OUT.said].map((id) => row.displayValues[id]), ['A bill', 'Jun 29, 2026', '1', '1,080.50 CAD', 'Yes', null]);
    strict_1.default.deepEqual((0, engine_list_js_1.standsForRecord)(source, row), {
        entityId: (0, view_condition_fixture_js_1.at)('entity.custom_repair_bill'),
        recordId: '7d1f0000-0000-4000-8000-000000000001',
    });
    const { list } = surfaceIn(listing);
    const state = (0, list_declaration_js_1.readDeclaredListState)(list, new URL('http://x.test/'));
    const file = (columns) => (0, list_declaration_js_1.declaredListCsv)(list, (0, engine_list_js_1.engineRowsWritten)(source.columns, [record({})], {
        file: new Set(columns),
    }), () => 'wrong', state.viewId);
    strict_1.default.match(file(COLUMNS), /\r\nSaw,2026-06-29,1,1080\.5,CAD\r\n/u);
    // Without the column of the currency an amount never stands alone.
    strict_1.default.match(file([money_out_engine_js_1.OUT.name, money_out_engine_js_1.OUT.left]), /,1080\.5 CAD,/u);
    strict_1.default.deepEqual((0, engine_list_js_1.totalsWords)(source.columns, [
        {
            fieldId: money_out_engine_js_1.OUT.left,
            sums: [
                { in: 'CAD', value: '200' },
                { in: 'USD', value: '12.5' },
            ],
        },
    ]), [{ label: 'Left', said: '200.00 CAD, 12.50 USD' }]);
});
(0, node_test_1.default)('a cell opens a page of the staff sign-in, and no other address', () => {
    const column = {
        columnId: 'acme.test:column.act',
        label: 'Act',
        value: { kind: 'page', label: 'Send it' },
    };
    const said = (path, staffOrigin, file = false) => {
        const values = { [column.columnId]: path };
        return [
            (0, engine_list_js_1.engineValueText)(column, values, {
                staffOrigin,
                ...(file && { file: new Set() }),
            }),
            (0, engine_list_js_1.staffPageInCell)([column], column.columnId, { values }, staffOrigin),
        ];
    };
    const origin = 'https://staff.test';
    const path = '/customer-links#company=1&record=a-b&action=issue';
    strict_1.default.deepEqual(said(path, origin), ['Send it', origin + path]);
    // Without a sign-in there is no such page, and a file has no link.
    strict_1.default.deepEqual(said(path), [null, null]);
    strict_1.default.equal(said(path, origin, true)[0], null);
    for (const wrong of [
        'https://elsewhere.test/',
        '//elsewhere.test/',
        '.elsewhere.test/',
        '@elsewhere.test',
        '/a/../b',
        '/x?next=//elsewhere.test',
        '/x#"><script>',
        '',
    ])
        strict_1.default.deepEqual(said(wrong, origin), [null, null], wrong);
    // Nothing goes by it.
    strict_1.default.equal((0, source_list_js_1.knownForAll)(column), false);
});
(0, node_test_1.default)('a colour goes by a value of the engine, on its own list and beside records', () => {
    const BILLS = (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL);
    const base = applied(listing, {
        kind: 'saveListView',
        surface: BILLS,
        label: 'With days late',
        columns: [(0, view_condition_fixture_js_1.at)(`list_column.${view_condition_fixture_js_1.BILL}_list_name`), money_out_engine_js_1.BILL_LATE],
        sort: [],
        filters: [],
    });
    const targets = () => (0, presentation_revision_js_1.presentationTargets)(definition(base), () => (0, index_js_1.engineCatalogue)(definition(base)));
    const rule = (surface, fieldId, more = {}) => ({
        kind: 'addPresentationRevision',
        surface,
        tones: [
            {
                target: 'row',
                fieldId,
                operator: 'greaterThan',
                compareTo: { value: '30' },
                tone: 'attention',
                reason: 'More than 30 days late',
                ...more,
            },
        ],
    });
    const operands = (surface) => targets()
        .find(({ surfaceId }) => surfaceId === surface)
        .operands.map(({ label }) => label);
    // The rows are the engine's, so no field of a record is offered for them; an
    // amount in the currency of each row has no one amount to compare with.
    strict_1.default.deepEqual(operands(LIST), [
        'Name',
        'What it is',
        'Due',
        'Days late',
        'Currency',
        'Asked for',
        'In words',
    ]);
    strict_1.default.ok(operands(BILLS).includes('Days late'));
    for (const [surface, fieldId] of [
        [LIST, money_out_engine_js_1.OUT.late],
        [BILLS, money_out_engine_js_1.BILL_LATE],
    ]) {
        const member = (0, presentation_revision_js_1.presentationMember)(targets(), rule(surface, fieldId));
        const def = definition(applied(base, member));
        const tones = (0, surface_presentation_js_1.evaluableTones)((0, surface_presentation_js_1.compilePresentation)(def, def.surfaces.find(({ surfaceId }) => surfaceId === surface)));
        const judged = (late) => (0, surface_presentation_js_1.presentRow)(tones, late === undefined ? {} : { [fieldId]: late }).row
            ?.reason;
        strict_1.default.deepEqual(['31', '30', null, undefined].map(judged), ['More than 30 days late', undefined, undefined, undefined], surface);
    }
    // A choice is said by its label, a yes or no by its word.
    const [asked] = (0, presentation_revision_js_1.presentationMember)(targets(), rule(LIST, money_out_engine_js_1.OUT.asked, { operator: 'equal', compareTo: { value: 'Yes' } })).toneRules;
    strict_1.default.match(JSON.stringify(asked), /"value":"true"/u);
    strict_1.default.throws(() => (0, presentation_revision_js_1.presentationMember)(targets(), rule(LIST, money_out_engine_js_1.OUT.left)), /Money still|listed|value/u);
});
(0, node_test_1.default)('a record type is called by its own list, never by a list over an engine that stands before it', () => {
    const query = 'example:query.custom_note_list';
    const list = (label, source) => ({
        label,
        surfaceRole: 'list',
        lifecycle: 'active',
        dataSourceQueryId: query,
        list: { columns: [], ...(source && { source }) },
    });
    const view = {
        projections: {
            surface: {
                payload: {
                    surfaces: [
                        list('Issued papers', { sourceId: 'example:source.issued' }),
                        list('Fee notes'),
                    ],
                },
            },
        },
    };
    strict_1.default.equal((0, pick_list_read_js_1.typeLabel)(view, 'example:entity.custom_note'), 'Fee notes');
});
(0, node_test_1.default)('the real sign-in leads to no list while one part of it is closed', () => {
    strict_1.default.equal((0, staff_review_kinds_js_1.staffMakesLists)(), false);
    strict_1.default.equal((0, staff_review_kinds_js_1.staffMakesLists)({ forGood: {}, untilOwnReview: {} }), true);
    for (const [kind, parts] of Object.entries(staff_review_kinds_js_1.READY_LIST_PARTS))
        for (const part of parts)
            strict_1.default.equal((0, staff_review_kinds_js_1.staffMakesLists)({ forGood: {}, untilOwnReview: { [kind]: [part] } }), false, `${kind} ${part}`);
});
(0, node_test_1.default)('a step of an engine may not take the name of a step of the list', () => {
    const asked = (steps) => (0, engine_relation_sql_js_1.engineRelationSql)({ kind: 'statement', text: 'SELECT 1', steps, values: [], columns: {} }, [], () => '$1');
    strict_1.default.throws(() => asked('due AS (SELECT 1), list_kept AS (SELECT 2)'), /named list_/u);
    strict_1.default.throws(() => asked('"list_rows" AS MATERIALIZED (SELECT 2)'), /named list_/u);
    strict_1.default.ok(asked('due AS (SELECT list_price AS p FROM prices)').apart);
});
