"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const time_js_1 = require("../../apps/web/src/engine-answers/time.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const time_clock_js_1 = require("../../apps/web/src/time-clock.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const entry = {
    entryId: '00000000-0000-4000-8000-000000000001',
    revision: 1,
    entityId: 'northstar.app:entity.custom_repair_order',
    recordId: '00000000-0000-4000-8000-000000000002',
    blockId: 'northstar.app:time.custom_repair_order',
    startedAt: '2031-03-04T08:15:00Z',
    zone: 'UTC',
    stale: false,
    title: 'RO-1042',
};
(0, node_test_1.default)('hours sum seconds and round once, half to even (the 17.45 h example)', () => {
    strict_1.default.equal((0, time_clock_js_1.hours)(14_280), '3.97 h');
    strict_1.default.equal((0, time_clock_js_1.hours)(14_280 + 16_440 + 32_100), '17.45 h');
    strict_1.default.equal((0, time_clock_js_1.hours)(0), '0.00 h');
    // 0.125 h = 450 s: exactly half a hundredth -> even (0.12).
    strict_1.default.equal((0, time_clock_js_1.hours)(450), '0.12 h');
    strict_1.default.equal((0, time_clock_js_1.hours)(1_350), '0.38 h'); // 0.375 -> 0.38 (7 is odd)
});
(0, node_test_1.default)('refusal sentences name the person and never promise a lead fix in slice 1', () => {
    const elsewhere = (0, time_clock_js_1.timeClockSentence)('timeClock.alreadyClockedIn', {
        name: 'Ben Okafor',
        elsewhere: entry,
    });
    strict_1.default.equal(elsewhere, 'Ben Okafor is clocked in to RO-1042 since 08:15. Clock out there first.');
    strict_1.default.equal((0, time_clock_js_1.timeClockSentence)('timeClock.alreadyClockedIn', {
        name: 'Ben Okafor',
        elsewhere: { ...entry, title: null },
        elsewhereFallback: 'a Repair order',
    }), 'Ben Okafor is clocked in to a Repair order since 08:15. Clock out there first.');
    strict_1.default.equal((0, time_clock_js_1.timeClockSentence)('worker.notLinked', { name: 'Olive Owner' }), "Olive Owner's sign-in is not linked to a worker. Ask an owner to link it on the Staff page.");
    strict_1.default.equal((0, time_clock_js_1.timeClockSentence)('timeClock.recordArchived', {
        name: 'Ana Ruiz',
        typeLabel: 'Repair order',
    }), 'This Repair order is archived. Time cannot be added.');
    for (const code of [
        'timeClock.alreadyClockedIn',
        'timeClock.alreadyHere',
        'timeClock.alreadyClockedOut',
        'timeClock.entryChanged',
        'timeClock.notThisRecord',
        'timeClock.notYourEntry',
        'timeClock.calendarUndeclared',
        'timeClock.rulesUndeclared',
        'worker.notLinked',
        'anything.else',
    ]) {
        const sentence = (0, time_clock_js_1.timeClockSentence)(code, { name: 'Ana Ruiz' });
        strict_1.default.ok(!/lead/iu.test(sentence), `${code} promises a lead: ${sentence}`);
        strict_1.default.ok(sentence.endsWith('.') || sentence.endsWith('?'), sentence);
    }
});
(0, node_test_1.default)('result sentences name the person from the writer, with hours on clock out', () => {
    strict_1.default.equal((0, time_clock_js_1.timeClockResultSentence)({
        personName: 'Ana Ruiz',
        state: 'open',
        startedAt: '2031-03-04T08:02:00Z',
        endedAt: null,
        seconds: null,
    }, 'UTC', 'RO-1042'), 'Ana Ruiz clocked in at 08:02 on RO-1042.');
    strict_1.default.equal((0, time_clock_js_1.timeClockResultSentence)({
        personName: 'Ana Ruiz',
        state: 'closed',
        startedAt: '2031-03-04T08:02:00Z',
        endedAt: '2031-03-04T12:00:00Z',
        seconds: 14_280,
    }, 'UTC'), 'Ana Ruiz clocked out at 12:00 (3.97 h).');
});
(0, node_test_1.default)("the indicator shows the viewer's clocks with Clock out, and names an unreadable record by its type only", () => {
    const label = () => 'Repair order';
    const now = new Date('2031-03-04T09:00:00Z');
    strict_1.default.equal((0, surface_composition_js_1.renderTimeClockIndicator)(null, label, now), '');
    strict_1.default.equal((0, surface_composition_js_1.renderTimeClockIndicator)({ name: 'Ana', flagOpenAfterHours: 12, entries: [] }, label, now), '');
    const html = (0, surface_composition_js_1.renderTimeClockIndicator)({ name: 'Ana', flagOpenAfterHours: 12, entries: [entry] }, label, now);
    strict_1.default.match(html, /Clocked in · RO-1042 · since 08:15/u);
    strict_1.default.match(html, /action="\/\?timeClock=clockOut"/u);
    strict_1.default.match(html, /name="entryRevision" value="1"/u);
    const hidden = (0, surface_composition_js_1.renderTimeClockIndicator)({
        name: 'Ana',
        flagOpenAfterHours: 12,
        entries: [{ ...entry, title: null }],
    }, label, now);
    strict_1.default.match(hidden, /Clocked in · a Repair order · since 08:15/u);
    strict_1.default.doesNotMatch(hidden, /RO-1042/u);
    const stale = (0, surface_composition_js_1.renderTimeClockIndicator)({
        name: 'Ana',
        flagOpenAfterHours: 12,
        entries: [{ ...entry, stale: true }],
    }, label, new Date('2031-03-04T21:00:00Z'));
    strict_1.default.match(stale, /Clocked in for 12 h 45 min\. Forgot to clock out\?/u);
});
const timeHtml = (rows) => (0, record_part_pages_js_1.drawnByDefault)((0, time_js_1.timeAnswers)(rows));
(0, node_test_1.default)('the Time list shows who, day, from, to (+1 day), hours, status and marks', () => {
    const html = timeHtml([
        {
            entryId: 'a',
            state: 'closed',
            personName: 'Ben Okafor',
            workDay: '2031-03-04',
            zone: 'UTC',
            startedAt: '2031-03-04T22:00:00Z',
            endedAt: '2031-03-05T02:00:00Z',
            seconds: 14_400,
            note: 'Replaced <b>seal</b> & hose',
            marks: [],
        },
        {
            entryId: 'b',
            state: 'open',
            personName: 'Ana Ruiz',
            workDay: '2031-03-05',
            zone: 'UTC',
            startedAt: '2031-03-05T08:02:00Z',
            endedAt: null,
            seconds: null,
            note: null,
            marks: ['Open too long'],
        },
    ]);
    const TIME = 'northstar.time:source.entries';
    const rows = (0, record_part_pages_js_1.knownRows)(html, TIME);
    strict_1.default.deepEqual(rows[0].slice(3, 6), ['02:00 +1 day', '4.00 h', 'Closed']);
    // TIME-NOTES-1: the note sits in its own entry's row, as text, never markup.
    strict_1.default.match(html, />Note<\/th>/u);
    strict_1.default.match(html, /Replaced &lt;b&gt;seal&lt;\/b&gt; &amp; hose<\/td>/u);
    strict_1.default.equal(rows[0][7], 'Replaced <b>seal</b> & hose');
    strict_1.default.equal(rows[1][7], '');
    strict_1.default.match(html, /Open since 08:02/u);
    strict_1.default.match(html, /Open too long/u);
    strict_1.default.match(timeHtml([]), /No time recorded yet\./u);
    strict_1.default.match(timeHtml(null), /Time could not be read\. Try again\./u);
});
(0, node_test_1.default)('Clock out returns to the page the person was on', () => {
    const html = (0, surface_composition_js_1.renderTimeClockIndicator)({ name: 'Ana', flagOpenAfterHours: 12, entries: [entry] }, () => 'Repair order', new Date('2031-03-04T09:00:00Z'), '/records/custom_repair_order?recordId=7&legalEntityId=3');
    strict_1.default.match(html, /name="returnTo" value="\/records\/custom_repair_order\?recordId=7&amp;legalEntityId=3"/u);
});
(0, node_test_1.default)('a crafted ?timeClockOutcome link says nothing; only the outcome this browser posted does', async () => {
    const page = {
        statusCode: 200,
        html: '<body><header class="topbar" data-time-clock></header></body>',
    };
    const gateway = {
        myOpenEntries: () => Promise.resolve({
            name: 'Ana Ruiz',
            flagOpenAfterHours: 12,
            entries: [],
        }),
        ownClockOut: () => Promise.resolve({ refused: 'x' }),
    };
    const read = (view) => view(undefined);
    const crafted = await (0, surface_composition_js_1.withTimeClockIndicator)(page, new URL('http://app.test/?timeClockOutcome=clockedOut'), gateway, read);
    strict_1.default.doesNotMatch(crafted.html, /clocked out/u);
    const posted = await (0, surface_composition_js_1.withTimeClockIndicator)(page, new URL('http://app.test/'), gateway, read, 'clockedOut');
    strict_1.default.match(posted.html, /Ana Ruiz clocked out\./u);
});
