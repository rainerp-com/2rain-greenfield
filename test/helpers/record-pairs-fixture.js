"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.followsAuthored = exports.applyFollows = exports.pairChain = exports.orderButtons = exports.secondRule = exports.firstRule = exports.pairTypes = exports.madeBy = exports.BACK = exports.OUT = exports.choice = void 0;
/**
 * RECORD-FOLLOWS-2 test fixture (test cases only, no business word in code):
 * one list of jobs, told apart by the choice "Direction".
 *   Hire:   an Order (Quote, Confirmed) has a Job Out for its first day and a
 *           Job Back for its last; an Exchange of the order has both of its
 *           own, on its one day.
 *   Repair: a Visit has a pick-up and a return, each at a day AND an hour.
 */
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
Object.defineProperty(exports, "applyFollows", { enumerable: true, get: function () { return record_follows_fixture_js_1.applyFollows; } });
Object.defineProperty(exports, "followsAuthored", { enumerable: true, get: function () { return record_follows_fixture_js_1.followsAuthored; } });
const choice = (field, option) => (0, record_follows_fixture_js_1.id)('option', `${field}_${option}`);
exports.choice = choice;
exports.OUT = (0, exports.choice)('job_direction', 'out');
exports.BACK = (0, exports.choice)('job_direction', 'back');
/** Out, then a second button beside it: Back, and what the first one writes. */
const pairOf = (source, target, first, second, to, [field, one, two], timed = false, back = source) => [
    (0, record_follows_fixture_js_1.button)(first[0], source, target, [first[1], to], {}, back, timed),
    (0, record_follows_fixture_js_1.button)(second[0], source, target, [second[1], to], { mark: { field: (0, record_follows_fixture_js_1.id)('field', field), option: two, first: one } }, back, timed),
];
const madeBy = (source, target, option) => (0, record_follows_fixture_js_1.id)('operation', `${source}_${target}${option ? `_as_custom_${target}_direction_${option}` : ''}_generate`);
exports.madeBy = madeBy;
const follower = (source, target, option, from, to, extra = {}) => ({
    kind: 'declareFollower',
    entity: (0, record_follows_fixture_js_1.id)('entity', source),
    madeBy: (0, exports.madeBy)(source, target, option),
    dateFrom: (0, record_follows_fixture_js_1.id)('field', from),
    dateTo: (0, record_follows_fixture_js_1.id)('field', to),
    callOff: [(0, record_follows_fixture_js_1.act)(target, 'call_off')],
    takeUp: (0, record_follows_fixture_js_1.act)(target, 'plan_again'),
    ...extra,
});
const moment = (of, label) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: (0, record_follows_fixture_js_1.id)('entity', of) },
    fieldId: (0, record_follows_fixture_js_1.id)('field', `${of}_${label.toLowerCase().replaceAll(' ', '_')}`),
    label,
    required: false,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
const direction = {
    label: 'Direction',
    type: 'choice',
    options: ['Out', 'Back'],
};
const job = (label, days) => {
    const local = label.toLowerCase();
    return [
        (0, record_follows_fixture_js_1.type)(label, [direction, ...days, { label: 'Driver', type: 'text' }]),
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
    ];
};
const pairTypes = () => [
    (0, record_follows_fixture_js_1.type)('Order', [(0, record_follows_fixture_js_1.date)('Goes out'), (0, record_follows_fixture_js_1.date)('Comes back')]),
    (0, record_follows_fixture_js_1.life)('order', [{ label: 'Quote' }, { label: 'Confirmed' }], [
        { label: 'Confirm', from: 'Quote', to: 'Confirmed' },
        { label: 'Back to quote', from: 'Confirmed', to: 'Quote' },
    ]),
    (0, record_follows_fixture_js_1.type)('Exchange', [(0, record_follows_fixture_js_1.date)('Day')]),
    (0, record_follows_fixture_js_1.link)('exchange', 'Order', 'order'),
    ...job('Job', [(0, record_follows_fixture_js_1.date)('Day')]),
    (0, record_follows_fixture_js_1.link)('job', 'Order', 'order'),
    // A thing on the order has days of its own.
    {
        kind: 'addLineTable',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'order'),
        label: 'Line',
        fields: [
            { label: 'Name', type: 'text', required: true },
            (0, record_follows_fixture_js_1.date)('Goes out'),
            (0, record_follows_fixture_js_1.date)('Comes back'),
        ],
    },
    // It is still changed after it is confirmed.
    {
        kind: 'extendLifecycle',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'order'),
        states: [],
        transitions: [],
        editableIn: ['Confirmed'],
    },
    (0, record_follows_fixture_js_1.link)('job', 'Line', record_follows_fixture_js_1.LINE),
    (0, record_follows_fixture_js_1.link)('job', 'Exchange', 'exchange'),
    (0, record_follows_fixture_js_1.type)('Visit', []),
    moment('visit', 'Picked up'),
    moment('visit', 'Brought back'),
    ...job('Trip', []),
    moment('trip', 'At'),
    (0, record_follows_fixture_js_1.link)('trip', 'Visit', 'visit'),
];
exports.pairTypes = pairTypes;
const CONFIRMED = { stages: [(0, record_follows_fixture_js_1.id)('state', 'order_confirmed')] };
const firstRule = () => follower('order', 'job', undefined, 'order_goes_out', 'job_day', CONFIRMED);
exports.firstRule = firstRule;
const secondRule = () => follower('order', 'job', 'back', 'order_comes_back', 'job_day', CONFIRMED);
exports.secondRule = secondRule;
const orderButtons = () => pairOf('order', 'job', ['Plan delivery', 'order_goes_out'], ['Plan collection', 'order_comes_back'], 'job_day', ['job_direction', exports.OUT, exports.BACK]);
exports.orderButtons = orderButtons;
const pairChain = () => [
    ...(0, exports.pairTypes)(),
    ...(0, exports.orderButtons)(),
    (0, exports.firstRule)(),
    (0, exports.secondRule)(),
    ...pairOf('exchange', 'job', ['Plan delivery', 'exchange_day'], ['Plan collection', 'exchange_day'], 'job_day', ['job_direction', exports.OUT, exports.BACK]),
    follower('exchange', 'job', undefined, 'exchange_day', 'job_day'),
    follower('exchange', 'job', 'back', 'exchange_day', 'job_day'),
    ...pairOf(record_follows_fixture_js_1.LINE, 'job', ['Plan delivery', `${record_follows_fixture_js_1.LINE}_goes_out`], ['Plan collection', `${record_follows_fixture_js_1.LINE}_comes_back`], 'job_day', ['job_direction', exports.OUT, exports.BACK], false, 'line'),
    follower(record_follows_fixture_js_1.LINE, 'job', undefined, `${record_follows_fixture_js_1.LINE}_goes_out`, 'job_day'),
    follower(record_follows_fixture_js_1.LINE, 'job', 'back', `${record_follows_fixture_js_1.LINE}_comes_back`, 'job_day'),
    ...pairOf('visit', 'trip', ['Plan pick-up', 'visit_picked_up'], ['Plan return', 'visit_brought_back'], 'trip_at', [
        'trip_direction',
        (0, exports.choice)('trip_direction', 'out'),
        (0, exports.choice)('trip_direction', 'back'),
    ], true),
    follower('visit', 'trip', undefined, 'visit_picked_up', 'trip_at'),
    follower('visit', 'trip', 'back', 'visit_brought_back', 'trip_at'),
];
exports.pairChain = pairChain;
