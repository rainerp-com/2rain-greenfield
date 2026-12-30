"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stopJobs = exports.fetchJob = exports.parsed = exports.stopRule = void 0;
/**
 * RENT-STOPS-1 (test cases only, no business word in code): two jobs that go
 * by the stop of a hire. A Fetch is needed from the stop on and for no other
 * day; a Visit is planned for the last day of the hire until it stops.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
const job = (label, of) => {
    const local = label.toLowerCase();
    return [
        (0, record_follows_fixture_js_1.type)(label, [(0, record_follows_fixture_js_1.date)('Day')]),
        (0, record_follows_fixture_js_1.life)(local, [
            { label: 'Planned' },
            { label: 'Under way' },
            { label: 'Done', role: 'success' },
            { label: 'Not needed' },
        ], [
            { label: 'Start', from: 'Planned', to: 'Under way' },
            { label: 'Finish', from: 'Under way', to: 'Done' },
            { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
            { label: 'Plan again', from: 'Not needed', to: 'Planned' },
        ]),
        (0, record_follows_fixture_js_1.link)(local, 'Hire', of),
    ];
};
const stopRule = (of, made, extra) => ({
    kind: 'declareFollower',
    entity: (0, record_follows_fixture_js_1.id)('entity', of),
    madeBy: (0, record_follows_fixture_js_1.id)('operation', `${of}_${made}_generate`),
    dateTo: (0, record_follows_fixture_js_1.id)('field', `${made}_day`),
    callOff: [(0, record_follows_fixture_js_1.act)(made, 'call_off')],
    takeUp: (0, record_follows_fixture_js_1.act)(made, 'plan_again'),
    ...extra,
});
exports.stopRule = stopRule;
const parsed = (chain) => chain.map((patch) => {
    const read = (0, index_js_1.parseCustomizationPatch)(patch);
    if (read.status !== 'parsed')
        throw new Error(JSON.stringify(read));
    return read.patch;
});
exports.parsed = parsed;
/** RENT-STOPS-1: a Fetch that goes by the stop, whose Start also says that the
 * driver has the thing on the truck. */
const fetchJob = (of, slot, collected) => (0, exports.parsed)([
    ...job('Fetch', of),
    (0, record_follows_fixture_js_1.button)('Plan fetch', of, 'fetch', undefined, {}, 'hire'),
    (0, exports.stopRule)(of, 'fetch', { stopOf: slot }),
    {
        kind: 'addLinkedStep',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'fetch'),
        action: 'Start',
        link: (0, record_follows_fixture_js_1.id)('relation', 'fetch_hire'),
        operation: collected,
    },
]);
exports.fetchJob = fetchJob;
/** `of`: the record that books, `slot`: its role. */
const stopJobs = (of, slot) => (0, exports.parsed)([
    ...job('Fetch', of),
    (0, record_follows_fixture_js_1.button)('Plan fetch', of, 'fetch', undefined, {}, 'hire'),
    (0, exports.stopRule)(of, 'fetch', { stopOf: slot }),
    ...job('Visit', of),
    (0, record_follows_fixture_js_1.button)('Plan visit', of, 'visit', [`${of}_ends_at`, 'visit_day'], {}, 'hire', true),
    (0, exports.stopRule)(of, 'visit', {
        stopOf: slot,
        dateFrom: (0, record_follows_fixture_js_1.id)('field', `${of}_ends_at`),
    }),
]);
exports.stopJobs = stopJobs;
