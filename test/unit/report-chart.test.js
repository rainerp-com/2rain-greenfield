"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUDGET-CHARTS-1: the chart of a company's own report: the report's own
 * figures, the rest under one name, nothing made up, readable without colour.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const report_chart_geometry_js_1 = require("../../apps/web/src/report-chart-geometry.js");
const report_chart_js_1 = require("../../packages/canonical-model/src/report-chart.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const declared_report_js_1 = require("../../packages/runtime/src/declared-report.js");
const report_chart_js_2 = require("../../packages/runtime/src/report-chart.js");
const M = 'northstar.app:measure.t_amount';
const FIELD = 'northstar.app:field.t_customer';
const chart = (shape) => ({
    kind: 'chart',
    shape,
    measureId: M,
});
const report = (outputs, operator = 'sum', dimension = { kind: 'direct', fieldId: FIELD }) => ({
    label: 'Sales',
    columns: [
        { fieldId: FIELD, type: 'text', label: 'Customer', columnName: 'c' },
    ],
    measures: [
        {
            measureId: M,
            label: 'Amount',
            operator: { kind: operator, fieldId: 'northstar.app:field.t_amount' },
        },
    ],
    revision: {
        revisionId: 'r',
        body: {
            version: 'grouped-report/v2',
            dimensions: [dimension],
            filters: [],
            measures: [],
            outputs,
        },
    },
});
const row = (key, value, code = 'CAD') => ({
    keys: [key],
    partition: { kind: 'currency', code },
    cells: [{ measureId: M, value, recordsWithoutMeasure: 0 }],
});
const words = {
    group: (r) => String(r.keys[0] ?? 'Unspecified'),
    partition: (r) => r.partition.kind === 'currency' ? r.partition.code : '',
};
const drawn = (r, groups, totals = []) => (0, report_chart_js_2.reportChart)(r, { groups, totals }, words);
/** The figures of a chart, without the group of the table each one leads to. */
const figures = (points) => points.map((point) => Object.fromEntries(Object.entries(point).filter(([key]) => key !== 'group')));
const month = { kind: 'calendar', fieldId: FIELD, unit: 'month' };
(0, node_test_1.default)('without the choice there is no chart', () => {
    strict_1.default.equal(drawn(report([{ kind: 'table' }]), [row('A', '1.00')]), null);
});
(0, node_test_1.default)('few groups: every one by name, the largest first, with the figure of the table', () => {
    const c = drawn(report([chart('bars')]), [
        row('A', '10.00'),
        row('B', '1200.50'),
        row('C', null),
    ]);
    strict_1.default.deepEqual(figures(c.parts[0].points), [
        { label: 'B', value: '1200.50' },
        { label: 'A', value: '10.00' },
        { label: 'C', value: null },
    ]);
    strict_1.default.deepEqual(c.parts[0].notes, []);
});
(0, node_test_1.default)('many groups: eleven by name and the rest as Other, to the cent of the total', () => {
    const groups = Array.from({ length: 40 }, (_, i) => row(`G${String(i).padStart(2, '0')}`, `${String(i + 1)}.10`));
    // 1 + … + 40 = 820, and 40 times 0.10.
    const c = drawn(report([chart('bars')]), groups, [row(null, '824.00')]);
    const { points, notes } = c.parts[0];
    strict_1.default.equal(points.length, 12);
    strict_1.default.equal(points[0].label, 'G39');
    // 30 to 40 are drawn: 385 and 1.10.
    strict_1.default.deepEqual(points.at(-1), {
        label: 'Other (29 groups)',
        value: '437.90',
    });
    strict_1.default.match(notes.join(), /other 29 together as Other/u);
});
(0, node_test_1.default)('the rest of an average is no average: it is said, not drawn', () => {
    const groups = Array.from({ length: 13 }, (_, i) => row(`G${String(i)}`, `${String(i + 1)}`));
    const { points, notes } = drawn(report([chart('bars')], 'average'), groups, [
        row(null, '7'),
    ]).parts[0];
    strict_1.default.equal(points.length, 11);
    strict_1.default.match(notes.join(), /other 2 are in the table/u);
});
(0, node_test_1.default)('two currencies are two charts, each with its own total', () => {
    const many = (code) => Array.from({ length: 13 }, (_, i) => row(`G${String(i)}`, '1.00', code));
    const c = drawn(report([chart('bars')]), [...many('CAD'), ...many('USD')], [row(null, '13.00'), row(null, '13.00', 'USD')]);
    strict_1.default.deepEqual(c.parts.map((p) => [p.partition, p.points.at(-1).value]), [
        ['CAD', '2.00'],
        ['USD', '2.00'],
    ]);
});
(0, node_test_1.default)('a line keeps the calendar: a month without records breaks it', () => {
    const c = drawn(report([chart('line')], 'sum', month), [
        row('2027-01', '5'),
        row('2027-02', '7'),
        row('2027-04', '-3'),
        row(null, '1'),
    ]);
    const { points, notes } = c.parts[0];
    strict_1.default.deepEqual(points.map((p) => p.at), [0, 1, 3]);
    strict_1.default.match(notes.join(), /no date/u);
    const at = (0, report_chart_geometry_js_1.lineAt)(points);
    strict_1.default.equal(at.pieces.length, 1, 'a line was drawn over the missing month');
    strict_1.default.equal(at.pieces[0].split(' ').length, 2);
    strict_1.default.equal(at.stops, true, 'a line that stops does not say so');
    strict_1.default.equal((0, report_chart_geometry_js_1.lineAt)(points.slice(0, 2)).stops, false);
    // Below zero stands under the level line.
    strict_1.default.ok(at.dots[2].y > at.zero && at.dots[0].y < at.zero);
});
(0, node_test_1.default)('a long line shows the latest 24 months and says so', () => {
    const groups = Array.from({ length: 30 }, (_, i) => row(`${String(2025 + Math.floor(i / 12))}-${String((i % 12) + 1).padStart(2, '0')}`, '1'));
    const { points, notes } = drawn(report([chart('line')], 'sum', month), groups).parts[0];
    strict_1.default.equal(points.length, 24);
    strict_1.default.equal(points[0].label, '2025-07');
    strict_1.default.match(notes.join(), /6 earlier ones are in the table/u);
});
(0, node_test_1.default)('a point that is two of the named ones is told once', () => {
    const p = (label, value) => ({ label, value });
    const told = (...points) => (0, report_chart_geometry_js_1.namedPoints)(points).map(([name, point]) => `${name}: ${point.label}`);
    strict_1.default.deepEqual(told(p('Jan', '5'), p('Feb', '7'), p('Mar', '9')), [
        'First and lowest: Jan',
        'Last and highest: Mar',
    ]);
    strict_1.default.deepEqual(told(p('Jan', '5'), p('Feb', '9'), p('Mar', '2')), [
        'First: Jan',
        'Last and lowest: Mar',
        'Highest: Feb',
    ]);
    strict_1.default.deepEqual(told(p('Jan', '5')), [
        'First, last, highest and lowest: Jan',
    ]);
    strict_1.default.deepEqual(told(p('Jan', null)), []);
});
(0, node_test_1.default)('bars stand on one zero, also below it', () => {
    const p = (value) => ({ label: '', value });
    strict_1.default.deepEqual((0, report_chart_geometry_js_1.barsAt)([p('30'), p('-10'), p(null), p('0')]), [
        { x: 25, width: 75 },
        { x: 0, width: 25 },
        null,
        { x: 25, width: 0 },
    ]);
});
(0, node_test_1.default)('what cannot be drawn is refused in words', () => {
    const choices = {
        outputs: [chart('line')],
        dimensions: [{ kind: 'direct' }],
        measures: [{ measureId: M }],
    };
    const says = (more, numeric = true) => (0, report_chart_js_1.chartChoiceProblem)({ ...choices, ...more }, () => numeric);
    strict_1.default.match(says({}), /by day, week or month/u);
    strict_1.default.equal(says({ dimensions: [month] }), null);
    strict_1.default.match(says({ dimensions: [month, month] }), /one group only/u);
    strict_1.default.match(says({ columns: {} }), /without Columns/u);
    strict_1.default.match(says({ subtotals: 'firstDimension' }), /without Columns/u);
    strict_1.default.match(says({ measures: [] }), /Choose a measure/u);
    strict_1.default.match(says({ dimensions: [month] }, false), /is a date/u);
    strict_1.default.equal(index_js_1.ReportChoicesSchema.shape.outputs.safeParse([{ kind: 'chart' }]).success, false);
});
(0, node_test_1.default)('the page has the chart and the table, names and figures as text', () => {
    const groups = [row('A <b>', '10.00'), row('B', '5.00')];
    const r = report([{ kind: 'table' }, chart('bars')]);
    const page = {
        kind: 'page',
        schemaVersion: 'x',
        groups,
        totals: [row(null, '15.00')],
        next: null,
        resultDigest: 'd',
        horizon: { readInstant: '', businessDate: '', zone: '', boundary: '' },
        dimensionTypes: [],
        dimensionLabels: ['Customer'],
        measureLabels: ['Amount'],
    };
    const html = (more) => (0, component_registry_js_1.groupedReportHtml)(r, new URL('http://x/?surface=s'), 'c', { ...page, ...more }, false);
    const withChart = html({ chart: drawn(r, groups) });
    strict_1.default.match(withChart, /<li data-chart-bar><span><a href="#report-row-0" aria-label="A &lt;b&gt;: 10\.00">A &lt;b&gt;<\/a><\/span><span>10\.00<\/span>/u);
    strict_1.default.match(withChart, /<table class="grouped-report-table">/u);
    strict_1.default.match(withChart, /<tr id="report-row-0"/u);
    // The page's rules allow no script and no inline style.
    strict_1.default.ok(!/style=|<script/u.test(withChart));
    strict_1.default.ok(!html({}).includes('report-chart'));
});
(0, node_test_1.default)('bars over time show the latest side by side, the earlier ones as Other', () => {
    const groups = Array.from({ length: 30 }, (_, i) => row(`${String(2025 + Math.floor(i / 12))}-${String((i % 12) + 1).padStart(2, '0')}`, i === 0 ? '100.00' : '1.00'));
    const { points, notes } = drawn(report([chart('bars')], 'sum', month), groups, [row(null, '129.00')]).parts[0];
    strict_1.default.deepEqual([points[0].label, points[10].label, points[11].value], ['2026-08', '2027-06', '118.00']);
    strict_1.default.match(notes.join(), /latest 11 months are drawn/u);
});
(0, node_test_1.default)('bars by month and place draw whole months, the latest that fit', () => {
    const two = report([chart('bars')], 'sum', month);
    two.revision.body.dimensions.push({
        kind: 'direct',
        fieldId: FIELD,
    });
    const rows = (places) => ['2027-01', '2027-02', '2027-03', '2027-04'].flatMap((m) => Array.from({ length: places }, (_, i) => ({
        ...row(m, String(places - i)),
        keys: [m, `P${String(i + 1).padStart(2, '0')}`],
    })));
    const at = (places) => {
        const { points, notes } = (0, report_chart_js_2.reportChart)(two, { groups: rows(places), totals: [row(null, '999')] }, { ...words, group: (r, i) => String(r.keys[i]) }).parts[0];
        return { labels: points.map((p) => p.label), notes: notes.join() };
    };
    const four = at(4);
    strict_1.default.deepEqual([four.labels.length, four.labels[0], four.labels[7], four.labels[8]], [9, '2027-03 · P01', '2027-04 · P04', 'Other (8 groups)'], 'a month is drawn in part');
    strict_1.default.match(four.notes, /latest 2 months are drawn/u);
    const twenty = at(20);
    strict_1.default.equal(twenty.labels[0], '2027-04 · P01', 'the largest is left out');
    strict_1.default.match(twenty.notes, /11 largest of the latest month are drawn/u);
});
(0, node_test_1.default)('a quantity keeps its unit in the chart', () => {
    const hours = {
        ...row('A', '14.10'),
        cells: [
            {
                measureId: M,
                value: '14.10',
                unitId: 'hour',
                recordsWithoutMeasure: 0,
            },
        ],
    };
    strict_1.default.deepEqual(figures(drawn(report([chart('bars')]), [hours]).parts[0].points), [{ label: 'A', value: '14.10', unit: 'hour' }]);
});
(0, node_test_1.default)('a report that may not be shown whole has no chart either', () => {
    const r = report([{ kind: 'table' }, chart('bars')]);
    const answer = (groups) => (0, declared_report_js_1.reportPage)({
        principalId: 'p',
        tenantId: 't',
        environmentId: 'e',
        release: { releaseId: 'r' },
        pointer: { fence: 1 },
        entryPolicyVersion: 'v',
    }, r, { queryId: 'q', company: 'c', parameters: {}, pageSize: 50 }, {
        groups: [row('A', '1.00'), row('B', '2.00')],
        totals: [row(null, '3.00')],
        facts: 2,
        horizon: {
            readInstant: '2027-04-01T00:00:00Z',
            businessDate: '2027-04-01',
            zone: 'UTC',
            boundary: '00:00',
        },
    }, { ...declared_report_js_1.REPORT_READER_POLICY, groups });
    strict_1.default.ok('chart' in answer(2));
    strict_1.default.deepEqual(answer(1), { kind: 'narrow' });
});
const pair = (first, second, value) => ({
    ...row(null, value),
    keys: [first, second],
});
const byTwo = (shape, operator = 'sum') => {
    const two = report([{ kind: 'table' }, chart(shape)], operator);
    two.revision.body.dimensions = [
        { kind: 'direct', fieldId: FIELD },
        { kind: 'direct', fieldId: FIELD },
    ];
    return two;
};
const twoWords = {
    ...words,
    group: (r, at = 0) => String(r.keys[at] ?? 'Unspecified'),
};
const grid = (r, groups) => (0, report_chart_js_2.reportChart)(r, { groups, totals: [] }, twoWords).parts[0];
(0, node_test_1.default)('stacked: parts keep their place, small ones stand together, and each bar adds up', () => {
    const groups = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].flatMap((part, at) => [
        pair('North', part, `${String(70 - at * 10)}.10`),
        ...(at ? [pair('South', part, '1.05')] : []),
    ]);
    const { grid: drawnGrid, notes } = grid(byTwo('stacked'), groups);
    strict_1.default.deepEqual(drawnGrid.across, ['a', 'b', 'c', 'd', 'e', 'Other']);
    strict_1.default.deepEqual(drawnGrid.rows.map(({ label, total }) => [label, total]), [
        ['North', '280.70'],
        ['South', '6.30'],
    ]);
    strict_1.default.equal(drawnGrid.rows[0].cells.at(-1).value, '30.20');
    // What South has none of stays empty: its other parts keep their colour.
    strict_1.default.equal(drawnGrid.rows[1].cells[0], null);
    strict_1.default.match(notes.join(' '), /other 2 together as Other/u);
});
(0, node_test_1.default)('stacked: a figure below zero has a bar of its own, and it is said', () => {
    const part = grid(byTwo('stacked'), [
        pair('North', 'a', '5.00'),
        pair('North', 'b', '-2.00'),
    ]);
    strict_1.default.equal(part.grid, undefined);
    strict_1.default.equal(part.points.length, 2);
    strict_1.default.match(part.notes[0], /below zero/u);
});
(0, node_test_1.default)('a shaded grid of an average has no totals and leaves out nothing silently', () => {
    const groups = Array.from({ length: 14 }, (_, at) => pair('North', `t${String(at)}`, String(at + 1)));
    const { grid: drawnGrid, notes } = grid(byTwo('heat', 'average'), groups);
    strict_1.default.equal(drawnGrid.rows[0].total, null);
    strict_1.default.equal(drawnGrid.rest, false);
    strict_1.default.match(notes.join(' '), /in the table/u);
});
(0, node_test_1.default)('both need two groups, and only what adds up is stacked', () => {
    const two = [
        { kind: 'direct', fieldId: FIELD },
        { kind: 'direct', fieldId: FIELD },
    ];
    const choices = (shape, dimensions) => ({
        outputs: [{ kind: 'table' }, chart(shape)],
        dimensions,
        measures: [{ measureId: M }],
        filters: [],
    });
    const yes = () => true;
    const no = () => false;
    strict_1.default.match((0, report_chart_js_1.chartChoiceProblem)(choices('heat', two.slice(1)), yes, yes), /exactly two groups/u);
    strict_1.default.match((0, report_chart_js_1.chartChoiceProblem)(choices('stacked', two), yes, no), /does not add up/u);
    strict_1.default.equal((0, report_chart_js_1.chartChoiceProblem)(choices('heat', two), yes, no), null);
    strict_1.default.equal((0, report_chart_js_1.chartChoiceProblem)(choices('stacked', two), yes, yes), null);
});
