"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const timeline_chart_js_1 = require("../../apps/web/src/timeline-chart.js");
// SCREENS-UPGRADE-1: what a timeline's bars show, warn about and change.
const START = 'x:field.start', FINISH = 'x:field.finish', DONE = 'x:field.done';
const source = (extra = {}, endConvention = 'inclusiveCivil') => ({
    kind: 'relatedInterval',
    interval: {
        kind: 'pair',
        start: { fieldId: START, granularity: 'date' },
        end: { fieldId: FINISH, granularity: 'date' },
        endConvention,
    },
    ...extra,
});
/** Fourteen days across the autumn clock change in Edmonton. */
const page = {
    zone: 'America/Edmonton',
    boundary: '00:00:00',
    date: '2025-10-27',
    nextDate: '2025-11-10',
    start: '2025-10-27T06:00:00.000Z',
    end: '2025-11-10T07:00:00.000Z',
};
const scale = (0, timeline_chart_js_1.timelineScale)(page);
const bar = (label, start, end, after, src = source()) => {
    const entry = {
        kind: 'interval',
        allDay: true,
        recordId: 'r',
        ownerId: label,
        start,
        end,
        facts: {},
        ...(after ? { after } : {}),
    };
    return { entry, label, ...(0, timeline_chart_js_1.barSpan)(scale, src, entry) };
};
(0, node_test_1.default)('a day keeps its place across a clock change', () => {
    strict_1.default.equal(scale.days.length, 14);
    // November 2 has 25 hours; a bar over it ends where November 3 starts.
    const span = (0, timeline_chart_js_1.barSpan)(scale, source(), bar('A', '2025-11-02', '2025-11-02').entry);
    strict_1.default.equal((span.to - span.from) / 3_600_000, 25);
    strict_1.default.equal(span.to, scale.boundary('2025-11-03'));
    strict_1.default.match((0, timeline_chart_js_1.timelineAxis)(scale, page.zone, 0), />Nov 2025</u);
});
(0, node_test_1.default)('percent done is held between 0 and 100 and blank stays blank', () => {
    const s = source({
        progress: { fieldId: DONE, fieldType: 'integerFieldType' },
    });
    strict_1.default.equal((0, timeline_chart_js_1.percentDone)(s, { [DONE]: '40' }), 40);
    strict_1.default.equal((0, timeline_chart_js_1.percentDone)(s, { [DONE]: '140' }), 100);
    strict_1.default.equal((0, timeline_chart_js_1.percentDone)(s, { [DONE]: '-5' }), 0);
    strict_1.default.equal((0, timeline_chart_js_1.percentDone)(s, { [DONE]: '' }), null);
    strict_1.default.equal((0, timeline_chart_js_1.percentDone)(source(), { [DONE]: '40' }), null);
    strict_1.default.doesNotMatch((0, timeline_chart_js_1.drawBar)(scale, bar('A', '2025-10-28', '2025-11-04'), null, false, false), /%<\/text>/u);
});
(0, node_test_1.default)('a bar that starts before what it waits for is finished says so', () => {
    const weld = { recordId: 'w', label: 'Weld', end: '2025-10-30' };
    const early = (start, src = source()) => (0, timeline_chart_js_1.barWarnings)(src, bar('Paint', start, '2025-11-05', weld, src), []);
    strict_1.default.deepEqual(early('2025-10-30'), ['Starts before Weld finishes']);
    strict_1.default.deepEqual(early('2025-10-31'), []);
    // An exclusive finish is over when its day begins.
    strict_1.default.deepEqual(early('2025-10-30', source({}, 'exclusive')), []);
    strict_1.default.deepEqual((0, timeline_chart_js_1.barWarnings)(source(), bar('Paint', '2025-10-28', '2025-10-29', 'hidden'), []), []);
});
(0, node_test_1.default)('an overlap is said only where the timeline asks for it', () => {
    const row = [
        bar('A', '2025-10-28', '2025-10-30'),
        bar('B', '2025-10-30', '2025-10-31'),
        bar('C', '2025-11-01', '2025-11-02'),
    ];
    strict_1.default.deepEqual((0, timeline_chart_js_1.barWarnings)(source(), row[0], row), []);
    const warn = source({ overlap: 'warn' });
    strict_1.default.deepEqual((0, timeline_chart_js_1.barWarnings)(warn, row[0], row), ['Overlaps B']);
    strict_1.default.deepEqual((0, timeline_chart_js_1.barWarnings)(warn, row[2], row), []);
});
(0, node_test_1.default)('a name is escaped inside the drawing', () => {
    const html = (0, timeline_chart_js_1.drawBar)(scale, bar('<b>&', '2025-10-27', '2025-11-08'), 10, true, true);
    strict_1.default.match(html, /&lt;b&gt;&amp; · 10 %/u);
    strict_1.default.doesNotMatch(html, /<b>/u);
    strict_1.default.match(html, /data-tone="late"/u);
});
const timeline = {
    surfaceId: 'x:surface.plan',
    calendarResourceRows: {
        body: { entityId: 'x:entity.step', sources: [source()] },
    },
};
const moved = (query, values = {}, of = timeline) => (0, timeline_chart_js_1.proposedDates)(of, {
    entityId: 'x:entity.step',
    recordId: 'r',
    values: { [START]: '2025-11-01', [FINISH]: '2025-11-03', ...values },
}, new URLSearchParams(query), (id) => (id === START ? 'Start' : 'Finish'));
(0, node_test_1.default)('a drag is counted from the dates the record has now', () => {
    strict_1.default.deepEqual(moved('move=both&by=-2')?.values, {
        [START]: '2025-10-30',
        [FINISH]: '2025-11-01',
    });
    strict_1.default.deepEqual(moved('move=end&by=2')?.values, {
        [START]: '2025-11-01',
        [FINISH]: '2025-11-05',
    });
    strict_1.default.deepEqual(moved('move=start&by=2')?.values, {
        [START]: '2025-11-03',
        [FINISH]: '2025-11-03',
    });
    // Nothing turns around, and nothing else can be filled in this way.
    strict_1.default.deepEqual(moved('move=start&by=3')?.values, {});
    strict_1.default.match(moved('move=start&by=3').words, /finish before it starts/u);
    strict_1.default.equal(moved('move=both&by=9999'), null);
    strict_1.default.equal(moved('move=both&by=1e3'), null);
    strict_1.default.equal(moved('move=title&by=1'), null);
    strict_1.default.deepEqual(moved('move=both&by=1', { [START]: '' })?.values, {});
    strict_1.default.equal(moved('shown=javascript:1')?.shown, null);
});
(0, node_test_1.default)('a timeline of another record type fills nothing', () => {
    const other = structuredClone(timeline);
    other.calendarResourceRows.body.entityId = 'x:entity.other';
    strict_1.default.equal(moved('move=both&by=1', {}, other), null);
});
