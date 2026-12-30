"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bookedPairs = exports.JOB = void 0;
/**
 * RECORD-FOLLOWS-2: the rental order of the three-in-one company with one list
 * of jobs: one for the day it starts, one for the day it ends, both followed
 * from the two dates its booking takes, which have a time.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const hire_correct_world_js_1 = require("./hire-correct-world.js");
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
const ORDER = hire_correct_world_js_1.RENTAL.replace(/^custom_/u, '');
exports.JOB = 'ride';
const option = (name) => (0, record_follows_fixture_js_1.id)('option', `${exports.JOB}_direction_${name}`);
const made = (as = '') => (0, record_follows_fixture_js_1.id)('operation', `${ORDER}_${exports.JOB}${as}_generate`);
const rule = (madeBy, from) => ({
    kind: 'declareFollower',
    entity: (0, record_follows_fixture_js_1.id)('entity', ORDER),
    madeBy,
    dateFrom: (0, record_follows_fixture_js_1.id)('field', `${ORDER}_${from}`),
    dateTo: (0, record_follows_fixture_js_1.id)('field', `${exports.JOB}_day`),
    stages: [(0, record_follows_fixture_js_1.id)('state', `${ORDER}_agreed`)],
    callOff: [(0, record_follows_fixture_js_1.act)(exports.JOB, 'call_off')],
    takeUp: (0, record_follows_fixture_js_1.act)(exports.JOB, 'plan_again'),
});
const bookedPairs = () => [
    (0, record_follows_fixture_js_1.type)('Ride', [
        { label: 'Direction', type: 'choice', options: ['Out', 'Back'] },
        (0, record_follows_fixture_js_1.date)('Day'),
    ]),
    (0, record_follows_fixture_js_1.life)(exports.JOB, [{ label: 'Planned' }, { label: 'Under way' }, { label: 'Not needed' }], [
        { label: 'Start', from: 'Planned', to: 'Under way' },
        { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
        { label: 'Plan again', from: 'Not needed', to: 'Planned' },
    ]),
    (0, record_follows_fixture_js_1.link)(exports.JOB, 'Order', ORDER),
    (0, record_follows_fixture_js_1.button)('Plan ride out', ORDER, exports.JOB, [`${ORDER}_starts_at`, `${exports.JOB}_day`], {}, 'order', true),
    (0, record_follows_fixture_js_1.button)('Plan ride back', ORDER, exports.JOB, [`${ORDER}_ends_at`, `${exports.JOB}_day`], {
        mark: {
            field: (0, record_follows_fixture_js_1.id)('field', `${exports.JOB}_direction`),
            option: option('back'),
            first: option('out'),
        },
    }, 'order', true),
    rule(made(), 'starts_at'),
    rule(made(`_as_custom_${exports.JOB}_direction_back`), 'ends_at'),
].map((patch) => {
    const parsed = (0, index_js_1.parseCustomizationPatch)(patch);
    if (parsed.status !== 'parsed')
        throw new Error(JSON.stringify(parsed));
    return parsed.patch;
});
exports.bookedPairs = bookedPairs;
