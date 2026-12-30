"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const work_log_js_1 = require("../../apps/web/src/work-log.js");
const row = (n, over = {}) => ({
    entryId: `76000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`,
    entryNo: n,
    kind: 'entry',
    categoryId: 'northstar.app:category.found',
    categoryLabel: 'Found',
    body: 'Main boom cylinder seal leaking.',
    authorName: 'Ana Ruiz',
    workerName: null,
    workerLinked: true,
    channel: 'person',
    whenText: 'Tue 8 Dec, 09:14',
    recordedAt: '2026-12-08T09:14:00Z',
    zone: 'Pacific/Auckland',
    ...over,
});
(0, node_test_1.default)('a card names the version author, the stored-zone time and the number', () => {
    strict_1.default.equal((0, work_log_js_1.cardHeaderText)(row(7)), 'Found · Ana Ruiz · Tue 8 Dec, 09:14 · #7');
    strict_1.default.equal((0, work_log_js_1.cardHeaderText)(row(8, {
        workerName: 'Ben W',
        channel: 'assistant',
        categoryLabel: null,
    })), 'Ana Ruiz · Ben W · via assistant · Tue 8 Dec, 09:14 · #8');
});
(0, node_test_1.default)('W11: entry text is shown as text, never as markup', () => {
    const html = (0, surface_composition_js_1.renderWorkLog)({
        label: 'Work log',
        rows: [
            row(1, { body: '<img src=x onerror=alert(1)>\n<script>x</script>' }),
        ],
    });
    strict_1.default.ok(!html.includes('<img'));
    strict_1.default.ok(!html.includes('<script'));
    strict_1.default.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    strict_1.default.ok(html.includes('\n'));
});
(0, node_test_1.default)('newest first by entry number, never by time (W14)', () => {
    const html = (0, surface_composition_js_1.renderWorkLog)({
        label: 'Work log',
        rows: [
            row(7, { whenText: 'Tue 8 Dec, 09:20' }),
            row(8, { whenText: 'Tue 8 Dec, 09:18' }),
        ],
    });
    strict_1.default.ok(html.indexOf('#8') < html.indexOf('#7'));
});
(0, node_test_1.default)('long text folds after 8 lines with Show all', () => {
    const body = Array.from({ length: 10 }, (_, i) => `line ${String(i)}`).join('\n');
    const parts = (0, work_log_js_1.foldedBody)(body);
    strict_1.default.equal(parts.shown.split('\n').length, 8);
    strict_1.default.equal(parts.rest.split('\n').length, 2);
    strict_1.default.ok((0, surface_composition_js_1.renderWorkLog)({ label: 'Work log', rows: [row(1, { body })] }).includes('Show all'));
    strict_1.default.ok(!(0, surface_composition_js_1.renderWorkLog)({ label: 'Work log', rows: [row(1)] }).includes('Show all'));
});
(0, node_test_1.default)('empty state, unlinked mark, unreadable log and older entries', () => {
    strict_1.default.ok((0, surface_composition_js_1.renderWorkLog)({ label: 'Work log', rows: [] }).includes('No entries yet. Add the first one: what you found, what you did, what&#39;s next.'));
    strict_1.default.equal((0, work_log_js_1.emptyStateSentence)(['Found', 'Did', 'Next']), 'No entries yet. Add the first one: found, did, next.');
    strict_1.default.ok((0, surface_composition_js_1.renderWorkLog)({
        label: 'Work log',
        rows: [row(1, { workerLinked: false })],
    }).includes('not linked to a worker'));
    strict_1.default.ok((0, surface_composition_js_1.renderWorkLog)({ label: 'Work log', rows: null }).includes('could not be read'));
    const many = Array.from({ length: 21 }, (_, i) => row(i + 1));
    strict_1.default.ok((0, surface_composition_js_1.renderWorkLog)({ label: 'Work log', rows: many }).includes('Show older'));
    strict_1.default.ok(!(0, surface_composition_js_1.renderWorkLog)({ label: 'Work log', rows: many.slice(0, 20) }).includes('Show older'));
});
(0, node_test_1.default)('the discussion hint shows only when the page has a discussion', () => {
    const hint = 'To ask a colleague something, use Discussion.';
    strict_1.default.ok((0, surface_composition_js_1.renderWorkLog)({
        label: 'Work log',
        rows: [],
        hasDiscussion: true,
    }).includes(hint));
    strict_1.default.ok(!(0, surface_composition_js_1.renderWorkLog)({ label: 'Work log', rows: [] }).includes(hint));
});
(0, node_test_1.default)('refusal sentences are plain, name the person, and entry-step codes return to entry', () => {
    strict_1.default.equal((0, work_log_js_1.workLogSentence)('worker.notLinked', { name: 'Carla Diaz' }), "Carla Diaz's sign-in is not linked to a worker. Ask an owner to link it on the Staff page.");
    strict_1.default.equal((0, work_log_js_1.workLogSentence)('workLog.textTooLong'), 'Keep an entry under 4,000 characters, or add a second entry.');
    strict_1.default.equal((0, work_log_js_1.workLogSentence)('workLog.recordArchived', { typeLabel: 'Repair order' }), 'This Repair order is archived. Its work log can be read, not added to.');
    for (const code of [
        'workLog.humanOnly',
        'workLog.inputRefused',
        'workLog.requestKeyConflict',
        'workLog.rulesUndeclared',
        'workLog.categoryRequired',
        'workLog.categoryUnknown',
        'workLog.textInvalid',
        'workLog.calendarMissing',
        'workLog.notPermitted',
        'something.else',
    ])
        strict_1.default.ok((0, work_log_js_1.workLogSentence)(code).length > 10);
    strict_1.default.ok((0, work_log_js_1.returnsToEntry)('workLog.textInvalid'));
    strict_1.default.ok((0, work_log_js_1.returnsToEntry)('workLog.categoryRequired'));
    strict_1.default.ok(!(0, work_log_js_1.returnsToEntry)('workLog.notPermitted'));
    strict_1.default.equal((0, work_log_js_1.workLogCode)(new Error('workLog.textInvalid')), 'workLog.textInvalid');
    strict_1.default.equal((0, work_log_js_1.workLogCode)(new Error('booking.closed')), null);
});
(0, node_test_1.default)('slice-1 block sentences promise no corrections and no photos', () => {
    const words = (0, work_log_js_1.workLogBlockSentences)('Repair order', {
        categories: { required: true, labels: ['Found', 'Did', 'Next'] },
        writers: 'permitted',
    });
    const text = words.join('\n');
    strict_1.default.ok(text.includes("Mistakes can't be fixed yet."));
    strict_1.default.ok(text.includes('Customers never see the work log.'));
    strict_1.default.ok(text.includes('Every entry is one of: Found, Did, Next.'));
    strict_1.default.ok(!/photo|correct or withdraw/iu.test(text.replace("Mistakes can't be fixed yet. A wrong entry stays, and a new entry says what was wrong.", '')));
});
(0, node_test_1.default)('D2: a three-line entry keeps its line breaks and nests no block in a paragraph', () => {
    const html = (0, surface_composition_js_1.renderWorkLog)({
        label: 'Shop notes',
        rows: [
            row(1, { body: 'Found the leak\nChanged the seal\nTest on Friday' }),
        ],
    });
    strict_1.default.ok(html.includes('Found the leak\nChanged the seal\nTest on Friday'));
    strict_1.default.ok(html.includes('<h2>Shop notes</h2>'));
    strict_1.default.ok(!/<p[^>]*>(?:(?!<\/p>).)*<details/su.test(html));
    const styles = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/src/ledger-styles.ts'), 'utf8');
    strict_1.default.match(styles, /\.work-log-body\{[^}]*white-space:pre-wrap/u);
    const long = (0, surface_composition_js_1.renderWorkLog)({
        label: 'Work log',
        rows: [
            row(2, {
                body: Array.from({ length: 12 }, (_, i) => `line ${String(i)}`).join('\n'),
            }),
        ],
    });
    strict_1.default.ok(!/<p[^>]*>(?:(?!<\/p>).)*<details/su.test(long));
});
