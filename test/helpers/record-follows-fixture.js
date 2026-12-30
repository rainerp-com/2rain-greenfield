"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.followChain = exports.assemblyFollower = exports.testFollower = exports.checkFollower = exports.lineFollower = exports.followButtons = exports.act = exports.generate = exports.button = exports.planned = exports.life = exports.link = exports.date = exports.type = exports.LINE = exports.entity = exports.id = exports.NS = void 0;
exports.followTypes = followTypes;
exports.applyFollows = applyFollows;
exports.followsAuthored = followsAuthored;
exports.followsRelease = followsRelease;
/**
 * RECORD-FOLLOWS-1 test fixture (test cases only, no business word in code):
 * three trades on one part.
 *   Hire:   an Order (Quote, Confirmed) with Lines; while the order is
 *           confirmed, a line with a date in "Stops on" has a Collection for
 *           that day; a Collection that is planned has a Check for that day.
 *   Repair: a Repair that is Agreed has a Final test for its "Promised" day,
 *           and the press goes on for a person who may not plan it.
 *   Making: a Unit that is in Painting has an Assembly. No date.
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const index_js_1 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
exports.NS = 'northstar.app';
const id = (kind, local) => `${exports.NS}:${kind}.custom_${local}`;
exports.id = id;
const entity = (local) => (0, exports.id)('entity', local);
exports.entity = entity;
/** The lines of an order, as Customize names them. */
exports.LINE = 'order_lines';
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
exports.type = type;
const date = (label) => ({ label, type: 'date' });
exports.date = date;
const link = (from, label, target) => ({
    kind: 'addLink',
    entity: (0, exports.entity)(from),
    label,
    target: (0, exports.entity)(target),
    required: false,
});
exports.link = link;
const life = (of, states, transitions) => ({
    kind: 'declareLifecycle',
    entity: (0, exports.entity)(of),
    initial: states[0].label,
    states,
    transitions,
});
exports.life = life;
/** Planned, started, done; called off, and back. */
const planned = (of) => (0, exports.life)(of, [
    { label: 'Planned' },
    { label: 'Under way' },
    { label: 'Finished', role: 'success' },
    { label: 'Not needed' },
], [
    { label: 'Start', from: 'Planned', to: 'Under way' },
    { label: 'Finish', from: 'Under way', to: 'Finished' },
    { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
    { label: 'Plan again', from: 'Not needed', to: 'Planned' },
]);
exports.planned = planned;
const button = (label, source, target, day, extra = {}, back = source, 
/** The first date has a time. */
timed = false) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: (0, exports.entity)(source),
    target: {
        kind: 'create',
        entity: (0, exports.entity)(target),
        backLink: (0, exports.id)('relation', `${target}_${back}`),
        header: [
            {
                from: (0, exports.id)('field', `${source}_name`),
                to: (0, exports.id)('field', `${target}_name`),
            },
            ...(day && !timed
                ? [{ from: (0, exports.id)('field', day[0]), to: (0, exports.id)('field', day[1]) }]
                : []),
        ],
        ...(day && timed
            ? { moments: [{ from: (0, exports.id)('field', day[0]), to: (0, exports.id)('field', day[1]) }] }
            : {}),
        repeat: 'once',
        ...extra,
    },
});
exports.button = button;
const generate = (source, target) => (0, exports.id)('operation', `${source}_${target}_generate`);
exports.generate = generate;
const act = (of, action) => (0, exports.id)('operation', `${of}_action_${action}`);
exports.act = act;
function followTypes() {
    return [
        (0, exports.type)('Order', []),
        (0, exports.life)('order', [{ label: 'Quote' }, { label: 'Confirmed' }], [
            { label: 'Confirm', from: 'Quote', to: 'Confirmed' },
            { label: 'Back to quote', from: 'Confirmed', to: 'Quote' },
        ]),
        // Lines of the order, as they stand in its own form.
        {
            kind: 'addLineTable',
            entity: (0, exports.entity)('order'),
            label: 'Line',
            fields: [
                { label: 'Name', type: 'text', required: true },
                (0, exports.date)('Stops on'),
                { label: 'Note', type: 'text' },
            ],
        },
        // A hire is extended after it is confirmed.
        {
            kind: 'extendLifecycle',
            entity: (0, exports.entity)('order'),
            states: [],
            transitions: [],
            editableIn: ['Confirmed'],
        },
        (0, exports.type)('Collection', [(0, exports.date)('Day')]),
        (0, exports.link)('collection', 'Line', exports.LINE),
        // A collection may be scheduled and still follow.
        (0, exports.life)('collection', [
            { label: 'Planned' },
            { label: 'Scheduled' },
            { label: 'Under way' },
            { label: 'Not needed' },
        ], [
            { label: 'Schedule', from: 'Planned', to: 'Scheduled' },
            { label: 'Start', from: 'Scheduled', to: 'Under way' },
            { label: 'Leave', from: 'Planned', to: 'Under way' },
            { label: 'Call off', from: 'Planned', to: 'Not needed', cancels: true },
            { label: 'Drop', from: 'Scheduled', to: 'Not needed', cancels: true },
            { label: 'Plan again', from: 'Not needed', to: 'Planned' },
        ]),
        (0, exports.type)('Check', [(0, exports.date)('On')]),
        (0, exports.link)('check', 'Collection', 'collection'),
        (0, exports.planned)('check'),
        (0, exports.type)('Repair', [(0, exports.date)('Promised')]),
        (0, exports.life)('repair', [{ label: 'Estimate' }, { label: 'Agreed' }], [
            { label: 'Agree', from: 'Estimate', to: 'Agreed' },
            { label: 'Reopen', from: 'Agreed', to: 'Estimate' },
        ]),
        (0, exports.type)('Test', [(0, exports.date)('Day')]),
        (0, exports.link)('test', 'Repair', 'repair'),
        (0, exports.planned)('test'),
        (0, exports.type)('Unit', []),
        (0, exports.life)('unit', [{ label: 'Cutting' }, { label: 'Painting' }], [
            { label: 'Paint', from: 'Cutting', to: 'Painting' },
            { label: 'Cut again', from: 'Painting', to: 'Cutting' },
        ]),
        (0, exports.type)('Assembly', []),
        (0, exports.link)('assembly', 'Unit', 'unit'),
        (0, exports.planned)('assembly'),
    ];
}
const followButtons = () => [
    (0, exports.button)('Plan collection', exports.LINE, 'collection', [`${exports.LINE}_stops_on`, 'collection_day'], {}, 'line'),
    (0, exports.button)('Plan check', 'collection', 'check', ['collection_day', 'check_on']),
    (0, exports.button)('Plan test', 'repair', 'test', ['repair_promised', 'test_day']),
    (0, exports.button)('Plan assembly', 'unit', 'assembly'),
];
exports.followButtons = followButtons;
const lineFollower = (extra = {}) => ({
    kind: 'declareFollower',
    entity: (0, exports.entity)(exports.LINE),
    madeBy: (0, exports.generate)(exports.LINE, 'collection'),
    dateFrom: (0, exports.id)('field', `${exports.LINE}_stops_on`),
    dateTo: (0, exports.id)('field', 'collection_day'),
    above: (0, exports.id)('relation', `${exports.LINE}_parent`),
    aboveStages: [(0, exports.id)('state', 'order_confirmed')],
    follows: ['planned', 'scheduled'].map((stage) => (0, exports.id)('state', `collection_${stage}`)),
    callOff: [(0, exports.act)('collection', 'call_off'), (0, exports.act)('collection', 'drop')],
    takeUp: (0, exports.act)('collection', 'plan_again'),
    ...extra,
});
exports.lineFollower = lineFollower;
const checkFollower = () => ({
    kind: 'declareFollower',
    entity: (0, exports.entity)('collection'),
    madeBy: (0, exports.generate)('collection', 'check'),
    dateFrom: (0, exports.id)('field', 'collection_day'),
    dateTo: (0, exports.id)('field', 'check_on'),
    stages: ['planned', 'scheduled', 'under_way'].map((stage) => (0, exports.id)('state', `collection_${stage}`)),
    callOff: [(0, exports.act)('check', 'call_off')],
    takeUp: (0, exports.act)('check', 'plan_again'),
});
exports.checkFollower = checkFollower;
const testFollower = (extra = {}) => ({
    kind: 'declareFollower',
    entity: (0, exports.entity)('repair'),
    madeBy: (0, exports.generate)('repair', 'test'),
    dateFrom: (0, exports.id)('field', 'repair_promised'),
    dateTo: (0, exports.id)('field', 'test_day'),
    stages: [(0, exports.id)('state', 'repair_agreed')],
    callOff: [(0, exports.act)('test', 'call_off')],
    withoutRight: 'goOn',
    ...extra,
});
exports.testFollower = testFollower;
/** No action that takes it up again: a new one is made instead. */
const assemblyFollower = (extra = {}) => ({
    kind: 'declareFollower',
    entity: (0, exports.entity)('unit'),
    madeBy: (0, exports.generate)('unit', 'assembly'),
    stages: [(0, exports.id)('state', 'unit_painting')],
    callOff: [(0, exports.act)('assembly', 'call_off')],
    ...extra,
});
exports.assemblyFollower = assemblyFollower;
const followChain = () => [
    ...followTypes(),
    ...(0, exports.followButtons)(),
    (0, exports.lineFollower)(),
    (0, exports.checkFollower)(),
    (0, exports.testFollower)(),
    (0, exports.assemblyFollower)(),
];
exports.followChain = followChain;
const base = () => JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
function applyFollows(chain, from = base()) {
    return (0, index_js_1.applyCustomizationPatches)(from, chain.map((patch) => {
        const parsed = (0, index_js_1.parseCustomizationPatch)(patch);
        if (parsed.status !== 'parsed')
            throw new Error(JSON.stringify(parsed));
        return parsed.patch;
    }));
}
function followsAuthored(chain = (0, exports.followChain)()) {
    const applied = applyFollows(chain);
    if (applied.status !== 'applied')
        throw new Error(JSON.stringify(applied));
    return applied.authored;
}
/** The compiled application an owner's changes give, ready to install. */
function followsRelease(chain = (0, exports.followChain)(), place) {
    const authored = followsAuthored(chain);
    place?.(authored);
    authored.package = base().package;
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, apply_js_1.customPermissionBindings)(authored));
}
