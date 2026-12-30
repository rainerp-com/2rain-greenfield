"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SMART-LIST-1: a saved view compares days, numbers and amounts. Customize, its
 * form, the approver's text, the reader, the request the page sends and what a
 * person who may not see a value is offered; `view-conditions` on PostgreSQL
 * reads the rows.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const link_set_dependents_js_1 = require("../../packages/canonical-model/src/link-set-dependents.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const calendar_js_1 = require("../../apps/web/src/calendar.js");
const list_declaration_js_1 = require("../../apps/web/src/list-declaration.js");
const withheld_fields_js_1 = require("../../apps/web/src/withheld-fields.js");
const condition_js_1 = require("../../packages/canonical-model/src/condition.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const render_js_1 = require("../../packages/customization/src/render.js");
const index_js_3 = require("../../packages/runtime/src/list-behavior/index.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
const view_condition_fixture_js_1 = require("../helpers/view-condition-fixture.js");
const plain = (0, view_condition_fixture_js_1.authoredWith)(false);
const saved = (0, view_condition_fixture_js_1.authoredWith)(true);
const listIn = (authored, type) => authored.surfaces.find((s) => s.surfaceId === (0, view_condition_fixture_js_1.listOf)(type))
    .list;
const comparedOf = (type) => (0, index_js_2.customizationTargets)(plain).lists.find(({ surfaceId }) => surfaceId === (0, view_condition_fixture_js_1.listOf)(type)).savedView.compared;
const refusal = (condition, type = view_condition_fixture_js_1.BILL) => {
    const result = (0, index_js_2.applyCustomizationPatches)(plain, [
        (0, line_host_fixture_js_1.patch)((0, view_condition_fixture_js_1.viewOf)(plain, type, 'Probe', condition)),
    ]);
    strict_1.default.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
    return result.status === 'refused' ? result.message : '';
};
(0, node_test_1.default)('Customize offers what a record type has to compare, and what its links name', () => {
    const offered = (type) => comparedOf(type).map(({ label, kind, currency }) => [
        label,
        kind,
        ...(currency
            ? [currency.kind === 'fixed' ? currency.code : currency.codes]
            : []),
    ]);
    strict_1.default.deepEqual(offered(view_condition_fixture_js_1.BILL), [
        ['Name', 'text'],
        ['Due', 'day'],
        ['Left', 'money', 'CAD'],
        ['Hours', 'number'],
        ['Note', 'text'],
    ]);
    strict_1.default.deepEqual(offered(view_condition_fixture_js_1.HIRE).slice(1), [
        ['Back', 'day'],
        ['Currency', 'text'],
        ['Rate', 'money', ['CAD', 'USD', 'EUR']],
        ['Depot', 'link'],
        ['Depot: Name', 'text'],
        ['Depot: Ramp', 'yesNo'],
    ]);
});
(0, node_test_1.default)('the form drafts the one language, and an empty row asks nothing', () => {
    const form = {
        kind: 'saveListView',
        surface: (0, view_condition_fixture_js_1.listOf)(view_condition_fixture_js_1.BILL),
        label: view_condition_fixture_js_1.LATE,
        view_values: JSON.stringify(comparedOf(view_condition_fixture_js_1.BILL)),
        view_match: 'all',
        view_test_1_of: view_condition_fixture_js_1.DUE,
        view_test_1_is: 'beforeToday',
        view_test_2_of: '',
        view_test_2_is: 'empty',
        view_test_5_of: view_condition_fixture_js_1.LEFT,
        view_test_5_is: 'moreThan',
        view_test_5_a: '0.00',
        view_test_5_currency: 'CAD',
    };
    const drafted = (more) => (0, customize_screen_js_1.patchFromForm)({ ...form, ...more })
        .conditions;
    strict_1.default.deepEqual(drafted({}), view_condition_fixture_js_1.lateBills);
    strict_1.default.equal(drafted({ view_test_1_of: '', view_test_5_of: '' }), undefined);
    strict_1.default.deepEqual(drafted({
        view_match: 'any',
        view_test_1_is: 'olderThanDays',
        view_test_1_a: '30',
        view_test_5_is: 'between',
        view_test_5_a: '10.50',
        view_test_5_b: '99',
    }), (0, view_condition_fixture_js_1.any)((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'lessThan', (0, view_condition_fixture_js_1.today)(-30)), (0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT), 'greaterThanOrEqual', (0, view_condition_fixture_js_1.number)('10.5', 'CAD')), (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT), 'lessThanOrEqual', (0, view_condition_fixture_js_1.number)('99', 'CAD')))));
    strict_1.default.deepEqual(drafted({ view_test_1_is: 'thisWeek', view_test_5_of: '' }), (0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'greaterThanOrEqual', (0, view_condition_fixture_js_1.today)(0, 'week')), (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'lessThan', (0, view_condition_fixture_js_1.today)(1, 'week'))));
    strict_1.default.deepEqual(drafted({ view_test_1_is: 'empty', view_test_5_of: '' }), (0, view_condition_fixture_js_1.empty)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE)));
    // A number that can be read two ways is refused, never guessed.
    const read = (left) => (0, index_js_2.parseCustomizationPatch)((0, view_condition_fixture_js_1.viewOf)(plain, view_condition_fixture_js_1.BILL, 'Probe', drafted({ view_test_5_a: left }))).status;
    strict_1.default.equal(read('1200'), 'parsed');
    strict_1.default.equal(read('1,200'), 'invalid');
});
(0, node_test_1.default)('it is stored with the currency each record names, and read in words', () => {
    const view = listIn(saved, view_condition_fixture_js_1.HIRE).views.find(({ viewId: id }) => id === (0, view_condition_fixture_js_1.viewId)(view_condition_fixture_js_1.HIRE, 'Dear in dollars'));
    strict_1.default.deepEqual(view.conditions.currencies, [{ of: view_condition_fixture_js_1.RATE, by: view_condition_fixture_js_1.CURRENCY }]);
    strict_1.default.equal(view.conditions.links, undefined);
    const ramp = listIn(saved, view_condition_fixture_js_1.HIRE).views.find(({ label }) => label === 'From a depot with a ramp');
    strict_1.default.deepEqual(ramp.conditions.links, [
        { relationId: view_condition_fixture_js_1.HIRE_DEPOT, queryId: (0, view_condition_fixture_js_1.at)(`query.${view_condition_fixture_js_1.DEPOT}_list`) },
    ]);
    const definition = (release) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(release));
    const { text } = (0, render_js_1.renderReleaseDiff)({
        diff: {
            changes: [view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.HIRE].map((type) => ({
                constructKind: 'surfaceDefinition',
                changeKind: 'changed',
                subjectId: (0, view_condition_fixture_js_1.listOf)(type),
            })),
        },
        from: definition(plain),
        to: definition(saved),
        storage: [],
    });
    strict_1.default.match(text, /It keeps only records where Due is before today and Left is more than CAD 0\. Days are the own days of each record’s company/u);
    strict_1.default.match(text, /where Due is empty or Due is more than 20 days ago or Hours is from 2 to 3\.5\./u);
    strict_1.default.match(text, /where Rate is more than USD 99\.5 and Depot is filled in\./u);
    strict_1.default.match(text, /where Depot: Ramp is yes\./u);
});
(0, node_test_1.default)('each refusal is said in words', () => {
    const due = (0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE);
    strict_1.default.equal(refusal((0, view_condition_fixture_js_1.compare)(due, 'greaterThan', (0, view_condition_fixture_js_1.number)('3'))), 'Due is a date. Compare it with a day.');
    strict_1.default.equal(refusal((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.HOURS), 'lessThan', (0, view_condition_fixture_js_1.today)())), 'Hours is not a date. Do not compare it with a day.');
    strict_1.default.equal(refusal((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.NOTE), 'lessThan', (0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.NOTE))), 'Note and Note cannot be compared with each other.');
    strict_1.default.equal(refusal((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT), 'greaterThan', (0, view_condition_fixture_js_1.number)('0'))), 'Say in which currency Left is compared.');
    strict_1.default.equal(refusal((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT), 'greaterThan', (0, view_condition_fixture_js_1.number)('0', 'USD'))), 'Left is not kept in USD. Choose CAD.');
    strict_1.default.equal(refusal((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.HOURS), 'lessThan', (0, view_condition_fixture_js_1.number)('4', 'CAD'))), 'Hours is not an amount, so it has no currency.');
    strict_1.default.equal(refusal((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.BACK), 'lessThan', (0, view_condition_fixture_js_1.today)())), 'Repair bill has nothing by that name to go by.');
    strict_1.default.equal(refusal((0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.today)(), 'greaterThan', due)), 'Name first what is compared, then what it is compared with.');
    strict_1.default.equal(refusal((0, view_condition_fixture_js_1.any)((0, view_condition_fixture_js_1.filled)(due), (0, view_condition_fixture_js_1.filled)(due))), 'The same condition stands there twice. Give each once.');
});
(0, node_test_1.default)('a condition that is none is no request', () => {
    const parsed = (where) => (0, condition_js_1.parseBoundCondition)({ where });
    const one = (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'equal', (0, view_condition_fixture_js_1.today)());
    strict_1.default.ok(parsed(one));
    strict_1.default.ok(parsed((0, view_condition_fixture_js_1.all)(...Array.from({ length: 8 }, () => one))));
    for (const wrong of [
        (0, view_condition_fixture_js_1.all)(...Array.from({ length: 9 }, () => one)),
        (0, view_condition_fixture_js_1.all)(),
        (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'equal', (0, view_condition_fixture_js_1.day)('2026-02-30')),
        (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.HOURS), 'equal', (0, view_condition_fixture_js_1.number)('1e3')),
        (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)('due; drop'), 'equal', (0, view_condition_fixture_js_1.today)()),
        (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE), 'equal', (0, view_condition_fixture_js_1.today)(99_999)),
        (0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.all)((0, view_condition_fixture_js_1.all)(one))),
        { ...one, more: true },
    ])
        strict_1.default.equal(parsed(wrong), null, JSON.stringify(wrong));
});
(0, node_test_1.default)('today, this week and this month are days of the company', () => {
    // 30 June 2026 is a Tuesday.
    const on = (add, of) => (0, condition_js_1.dayMeant)({ add, of }, '2026-06-30');
    strict_1.default.equal(on(-30, 'day'), '2026-05-31');
    strict_1.default.equal(on(0, 'week'), '2026-06-29');
    strict_1.default.equal(on(1, 'week'), '2026-07-06');
    strict_1.default.equal(on(0, 'month'), '2026-06-01');
    strict_1.default.equal(on(7, 'month'), '2027-01-01');
    strict_1.default.equal((0, condition_js_1.dayMeant)({ add: 0, of: 'week' }, '2026-07-05'), '2026-06-29');
});
(0, node_test_1.default)('what is not known is neither true nor false', () => {
    const answer = (condition, left, code = 'CAD') => (0, condition_js_1.conditionTruth)(condition, (operand) => operand.kind === 'field' && operand.fieldId === view_condition_fixture_js_1.LEFT && left !== null
        ? {
            kind: 'decimal',
            value: left,
            precision: 38,
            scale: 18,
            currency: code,
            unit: null,
        }
        : null, '2026-06-30');
    const more = (0, view_condition_fixture_js_1.compare)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.LEFT), 'greaterThan', (0, view_condition_fixture_js_1.number)('0', 'CAD'));
    const not = { kind: 'not', schemaVersion: 'v6', term: more };
    strict_1.default.equal(answer(more, '80'), 'true');
    strict_1.default.equal(answer(more, '0'), 'false');
    strict_1.default.equal(answer(more, null), 'unknown');
    strict_1.default.equal(answer(not, null), 'unknown');
    strict_1.default.equal(answer(more, '900', 'USD'), 'unknown');
    // One amount that cannot be compared says nothing of the other terms.
    strict_1.default.equal(answer((0, view_condition_fixture_js_1.any)(more, (0, view_condition_fixture_js_1.empty)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE))), '900', 'USD'), 'true');
    strict_1.default.equal(answer((0, view_condition_fixture_js_1.all)(more, (0, view_condition_fixture_js_1.empty)((0, view_condition_fixture_js_1.value)(view_condition_fixture_js_1.DUE))), '900', 'USD'), 'unknown');
});
(0, node_test_1.default)('the page, the count and the CSV ask the same; an older reader refuses', () => {
    const list = listIn(saved, view_condition_fixture_js_1.BILL);
    const state = (0, list_declaration_js_1.readDeclaredListState)(list, new URL(`http://x.test/?view=${(0, view_condition_fixture_js_1.viewId)(view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LATE)}`));
    const queryId = (0, view_condition_fixture_js_1.at)(`query.${view_condition_fixture_js_1.BILL}_list`);
    for (const mode of ['page', 'count', 'export']) {
        const args = (0, list_declaration_js_1.declaredListArguments)(list, state, {
            mode,
            now: new Date(0),
            queryId,
            scopeArguments: {},
            exportMaximumResultCount: 1000,
        });
        strict_1.default.deepEqual((0, index_js_3.parseSharedListArguments)(args, {
            declaredParameterIds: [],
            exportMaximumResultCount: 1000,
            maximumResultCount: 100,
            queryId,
        }).conditions, { where: view_condition_fixture_js_1.lateBills }, mode);
    }
    strict_1.default.equal((0, index_js_1.surfacesHaveConditions)(saved.surfaces), true);
    strict_1.default.equal((0, index_js_1.surfacesHaveConditions)(plain.surfaces), false);
    strict_1.default.ok(index_js_1.VIEW_CONDITION_SURFACE_READER > 262);
    // A Calendar offers no tab for a view it cannot open.
    strict_1.default.deepEqual((0, calendar_js_1.calendarTabs)(list.views).map(({ label }) => label), ['All']);
});
(0, node_test_1.default)('the counts of the tabs come with a later page of a source, and of no other list', () => {
    const queryId = 'northstar.app:query.custom_repair_bill_list';
    const ask = (more) => (0, index_js_3.parseSharedListArguments)({
        includeArchived: false,
        list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 25,
            relationLabels: [],
            schemaVersion: index_js_3.SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            viewCounts: [{ viewId: 'acme.moneyout:list_view.late', filters: [] }],
            ...more,
        },
    }, {
        declaredParameterIds: [],
        exportMaximumResultCount: 1000,
        maximumResultCount: 100,
        queryId,
    });
    const source = 'acme.moneyout:source.open';
    const refused = /view counts are requested without export or a cursor/u;
    strict_1.default.equal(ask({}).viewCounts.length, 1);
    strict_1.default.throws(() => ask({ cursor: 'x' }), refused);
    strict_1.default.throws(() => ask({ outputMode: 'export' }), refused);
    strict_1.default.throws(() => ask({ outputMode: 'export', source }), refused);
    // Past that rule: what is refused now is the cursor made up here.
    strict_1.default.throws(() => ask({ cursor: 'x', source }), (error) => !refused.test(error.message));
});
(0, node_test_1.default)('who may not see an amount is offered neither its column nor a view that goes by it', () => {
    const surface = {
        list: listIn(saved, view_condition_fixture_js_1.BILL),
    };
    const { list } = (0, withheld_fields_js_1.surfaceWithoutFields)(surface, new Set([view_condition_fixture_js_1.LEFT]));
    strict_1.default.deepEqual(list.views.map(({ label }) => label), ['All', 'Look at these'], 'a view that goes by an amount was offered to somebody who may not see it');
    strict_1.default.ok(!list.columns.some(({ field }) => field === view_condition_fixture_js_1.LEFT));
    // Nor by the value that says in which currency it is.
    const hires = (0, withheld_fields_js_1.surfaceWithoutFields)({ list: listIn(saved, view_condition_fixture_js_1.HIRE) }, new Set([view_condition_fixture_js_1.CURRENCY]));
    strict_1.default.deepEqual(hires.list.views.map(({ label }) => label), ['All', 'Late back', 'From a depot with a ramp']);
});
(0, node_test_1.default)('a link that a view goes by may still be changed later: the view reads it live', () => {
    const link = String(saved.relations.find(({ relationId }) => JSON.stringify(listIn(saved, view_condition_fixture_js_1.HIRE).views).includes(String(relationId)) && relationId).relationId);
    const { references } = (0, link_set_dependents_js_1.classifyLinkDependents)(saved, link);
    const ofViews = references.filter(({ path }) => path.includes('.conditions'));
    strict_1.default.ok(ofViews.length > 1, JSON.stringify(references));
    strict_1.default.deepEqual(ofViews.filter((one) => one.class !== 'emit'), []);
});
