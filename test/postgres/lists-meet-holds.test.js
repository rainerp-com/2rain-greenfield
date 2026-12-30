"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-204 (estimate 423 s)
/**
 * BATCH-262, STEPS-1 with BOOKING-EDGES-1 and SERVICE-DUE-1, on PostgreSQL. A
 * rent takes a loader out and lets it go by lists of steps: where the loader's
 * own rule refuses, the rent goes on and has nothing it should not have; after
 * an exchange every step of the list is about the loader the rent has now; and
 * a list that would make a service while the last is open says so in its
 * review.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const step_actions_js_1 = require("../../apps/web/src/step-actions.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const entity = (type) => `${agent_world_js_1.NS}:entity.${type}`;
const field = (local) => `${agent_world_js_1.NS}:field.${local}`;
const [LOADER, RENT, SERVICE, PAPER] = [
    'custom_trailers',
    'custom_rents',
    'custom_services',
    'custom_papers',
];
const MAKE = 'Make service';
const RULE = 'Count the loader before it goes back.';
function changes() {
    const { base, changes: own } = (0, three_in_one_setup_js_1.composeThreeInOne)();
    const more = [];
    const add = (...patches) => more.push(...patches);
    const now = () => {
        const applied = customization.applyCustomizationPatches(base, [
            ...own.map((change) => change.patch),
            ...more,
        ]);
        strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
        return applied.authored;
    };
    const type = (label, local, fields, stages, moves) => add({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
    }, {
        kind: 'declareLifecycle',
        entity: entity(local),
        initial: stages[0],
        states: stages.map((stage) => ({ label: stage, role: 'inProgress' })),
        transitions: moves.map(([action, from, to, cancels]) => ({
            label: action,
            from,
            to,
            ...(cancels ? { cancels } : {}),
        })),
    });
    type('Papers', PAPER, [], ['Open', 'Passed'], [['Pass', 'Open', 'Passed']]);
    type('Trailers', LOADER, [
        { label: 'Counted', type: 'text' },
        { label: 'Ready', type: 'text' },
        { label: 'Last serviced', type: 'date' },
    ], ['Available', 'Out', 'Sold', 'Set aside'], [
        ['Hand out', 'Available', 'Out'],
        ['Take back', 'Out', 'Available'],
        ['Sell', 'Available', 'Sold'],
        ['Set aside', 'Out', 'Set aside'],
    ]);
    type('Services', SERVICE, [
        { label: 'Done on', type: 'date' },
        { label: 'Read on', type: 'date' },
        { label: 'Hours', type: 'decimal', scale: 1 },
        { label: 'Why lower', type: 'text' },
    ], ['Planned', 'Done'], [['Finish', 'Planned', 'Done']]);
    type('Rents', RENT, [
        { label: 'Read on', type: 'date' },
        { label: 'Hours', type: 'decimal', scale: 1 },
    ], [
        'Agreed',
        'On hire',
        'Closed',
        'Settled',
        'Written off',
        'Called off',
        'Given up',
    ], [
        ['Start', 'Agreed', 'On hire'],
        ['Close', 'On hire', 'Closed'],
        ['Settle', 'On hire', 'Settled'],
        ['Write off', 'On hire', 'Written off'],
        ['Call off', 'On hire', 'Called off', true],
        ['Give up', 'On hire', 'Given up', true],
    ]);
    const link = (from, label, to) => ({
        kind: 'addLink',
        entity: entity(from),
        label,
        target: entity(to),
        required: false,
    });
    /** The loader's own rule: this field is filled before that move. */
    const needs = (name, action, message) => ({
        kind: 'addValidation',
        rule: {
            kind: 'validationRule',
            schemaVersion: 'v6',
            ruleId: `${agent_world_js_1.NS}:rule.${LOADER}_${name}`,
            targetId: entity(LOADER),
            boundOperationIds: [(0, booking_edges_world_js_1.op)(`${LOADER}_action_${action}`)],
            trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
            absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
            effect: 'refuse',
            existingRecords: 'grandfather',
            message,
            fieldAnchors: [field(`${LOADER}_${name}`)],
            predicate: {
                schemaVersion: 'v6',
                kind: 'required',
                operand: {
                    schemaVersion: 'v6',
                    kind: 'field',
                    fieldId: field(`${LOADER}_${name}`),
                    select: 'value',
                },
            },
        },
    });
    add(link(LOADER, 'Paper', PAPER), link(RENT, 'Loader', LOADER), link(RENT, 'Paper', PAPER), link(SERVICE, 'Rent', RENT), link(SERVICE, 'Loader', LOADER), {
        kind: 'addMeterReading',
        entity: entity(SERVICE),
        meter: 'Hours',
        link: `${agent_world_js_1.NS}:relation.${SERVICE}_loader`,
        dayField: field(`${SERVICE}_read_on`),
        readingField: field(`${SERVICE}_hours`),
        reasonField: field(`${SERVICE}_why_lower`),
    }, needs('counted', 'take_back', RULE), needs('ready', 'hand_out', 'Get the loader ready first.'), {
        kind: 'guardMove',
        entity: entity(LOADER),
        action: 'Take back',
        requires: {
            kind: 'linkedIn',
            link: `${agent_world_js_1.NS}:relation.${LOADER}_paper`,
            states: ['Passed'],
            whenEmpty: 'allow',
        },
        otherwise: 'warn',
    }, {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: MAKE,
        source: entity(LOADER),
        target: {
            kind: 'create',
            entity: entity(SERVICE),
            backLink: `${agent_world_js_1.NS}:relation.${SERVICE}_loader`,
            header: [
                { from: field(`${LOADER}_name`), to: field(`${SERVICE}_name`) },
            ],
            repeat: 'eachPress',
        },
    }, {
        kind: 'declareDue',
        entity: entity(LOADER),
        followUp: `${agent_world_js_1.NS}:relation.${SERVICE}_loader`,
        label: 'Yearly service',
        every: '365',
        unit: 'day',
        soonDays: '30',
        doneStates: [`${agent_world_js_1.NS}:state.${SERVICE}_done`],
        doneDay: field(`${SERVICE}_done_on`),
        startDay: field(`${LOADER}_last_serviced`),
    });
    const resource = customization.draftBookableResource(customization.bookableResourceTargets(now()), {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: entity(LOADER) },
    });
    const slot = customization.draftBookingSlot(customization.bookableResourceTargets(now()), customization.bookingOwnerTargets(now()), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: entity(RENT),
            resourceEntityId: entity(LOADER),
            role: 'loader',
            roleLabel: 'Loader',
            fulfilment: 'tracked',
            maxBackdateDays: 2,
        },
    }, [resource]);
    add(resource, slot);
    add(customization.draftResourceBlock((0, booking_rules_js_1.bookingRuleTargets)(now()), {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: entity(LOADER),
            fieldId: `${agent_world_js_1.NS}:derived_state_field.machine.${LOADER}`,
            values: [
                `${agent_world_js_1.NS}:state.${LOADER}_out`,
                `${agent_world_js_1.NS}:state.${LOADER}_set_aside`,
            ],
        },
    }));
    add((0, booking_slot_exchange_js_1.draftSlotExchange)((0, booking_slot_exchange_js_1.slotExchangeTargets)(now()), {
        action: 'allowExchange',
        slotId: slot.slotId,
    }));
    const make = now().operations.find(({ label }) => label === MAKE).operationId;
    const step = (action, operation, goesOn = false) => ({
        kind: 'addLinkedStep',
        entity: entity(RENT),
        action,
        link: `${agent_world_js_1.NS}:relation.${RENT}_loader`,
        operation,
        ...(goesOn ? { whenRefused: 'goOn' } : {}),
    });
    add(step('Start', (0, booking_edges_world_js_1.op)(`${LOADER}_action_hand_out`), true), step('Close', (0, booking_edges_world_js_1.op)(`${LOADER}_action_take_back`), true), step('Settle', (0, booking_edges_world_js_1.op)(`${LOADER}_action_take_back`)), step('Settle', make), 
    // A list of two steps on an action that also opens a record.
    ...['Call off', 'Give up'].map((action) => ({
        kind: 'addLinkedStep',
        entity: entity(RENT),
        action,
        link: `${agent_world_js_1.NS}:relation.${RENT}_paper`,
        operation: (0, booking_edges_world_js_1.op)(`${PAPER}_action_pass`),
    })), step('Give up', (0, booking_edges_world_js_1.op)(`${LOADER}_action_set_aside`)), step('Write off', (0, booking_edges_world_js_1.op)(`${LOADER}_action_take_back`)), {
        kind: 'addLinkedStep',
        entity: entity(RENT),
        action: 'Write off',
        link: `${agent_world_js_1.NS}:relation.${RENT}_paper`,
        operation: (0, booking_edges_world_js_1.op)(`${PAPER}_action_pass`),
    });
    const offers = (0, index_js_1.openedRecordTargets)((0, three_in_one_setup_js_1.normalized)(now()));
    const opens = offers.find((one) => one.operation === (0, booking_edges_world_js_1.op)(`${RENT}_action_write_off`) &&
        one.opens.id === entity(SERVICE));
    strict_1.default.ok(opens, 'a list of moves keeps an action from opening a record');
    add((0, index_js_1.draftOpenedRecord)(offers, opens.operation, {
        record: opens.opens.id,
        link: opens.links[0].id,
        copies: [
            ...['name', 'read_on', 'hours'].map((name) => ({
                to: field(`${SERVICE}_${name}`),
                from: field(`${RENT}_${name}`),
            })),
            {
                to: `${agent_world_js_1.NS}:relation.${SERVICE}_loader`,
                from: `${agent_world_js_1.NS}:relation.${RENT}_loader`,
            },
        ],
    }));
    return more;
}
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('lists-meet-holds', (0, booking_edges_world_js_1.edgesRelease)(changes())));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const loader = async (w, name, values = { ready: 'yes', counted: 'yes' }, links = {}) => (await w.world.create(LOADER, { name, ...values }, links)).recordId;
const edit = async (w, id, values) => w.world.invoke(`${LOADER}_update`, {
    recordId: id,
    expectedRevision: (await w.world.read(LOADER, id)).revision,
    patch: Object.fromEntries(Object.entries(values).map(([name, value]) => [
        field(`${LOADER}_${name}`),
        value,
    ])),
});
const has = async (w, unit) => (await (0, booking_edges_exchange_js_1.holds)(w, unit)).filter(({ until }) => !until).map((r) => r.holder);
/** How many services carry this name: each is made with its source's. */
const services = async (w, name) => (await w.world.list(`${agent_world_js_1.NS}:query.${SERVICE}_list`)).filter((row) => row.values[field(`${SERVICE}_name`)] === name).length;
const outcomes = ({ review }) => [
    ...(review.moveLines ?? []).map((l) => [l.targetRecordId, l.outcome]),
    ...(review.actionLines ?? []).map((l) => [l.targetRecordId, l.outcome]),
];
const said = (result) => JSON.stringify(result.capabilityResult ?? null);
(0, node_test_1.default)('a step that takes the loader and stays undone leaves the rent with nothing', async () => {
    const w = await shared();
    const unit = await loader(w, 'Loader A', {});
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent A', unit);
    const reviewed = await w.review(RENT, rent.id, 'start');
    strict_1.default.ok(reviewed.grant, JSON.stringify(reviewed.review));
    await w.confirm(RENT, 'start', reviewed);
    strict_1.default.equal(await w.state(RENT, rent.id), 'on_hire');
    strict_1.default.equal(await w.state(LOADER, unit), 'available');
    strict_1.default.deepEqual(await (0, booking_edges_exchange_js_1.holds)(w, unit), [], 'a rent has a loader that its step never took');
});
(0, node_test_1.default)('where the step will not be done, the person who presses needs its right all the same', async () => {
    const w = await shared();
    const unit = await loader(w, 'Loader E');
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent E', unit);
    await w.move(LOADER, unit, 'sell');
    const told = await w.review(RENT, rent.id, 'start');
    strict_1.default.deepEqual(outcomes(told), [[unit, 'wrongState']]);
    strict_1.default.ok(told.grant, 'the owner said that the rent goes on without it');
    const admin = new pg_1.default.Pool({ connectionString: w.world.databaseUrl });
    const right = (set) => admin.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=${set} WHERE permission_id LIKE $1`, [`%${LOADER}%hand_out%`]);
    try {
        strict_1.default.ok((await right('now()')).rowCount, 'no right was taken away');
        const { review, grant } = await w.review(RENT, rent.id, 'start');
        strict_1.default.deepEqual([review.moveLines[0].outcome, grant], ['permission', undefined], 'a yes is offered to somebody who may not do the step');
    }
    finally {
        await right('NULL');
        await admin.end();
    }
    await w.confirm(RENT, 'start', await w.review(RENT, rent.id, 'start'));
    strict_1.default.equal(await w.state(RENT, rent.id), 'on_hire');
    strict_1.default.deepEqual(await (0, booking_edges_exchange_js_1.holds)(w, unit), []);
});
(0, node_test_1.default)('a rent that ends lets the loader go also where the loader’s own rule keeps it out, and says so', async () => {
    const w = await shared();
    const unit = await loader(w, 'Loader B', { ready: 'yes' });
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent B', unit);
    strict_1.default.deepEqual(await rent.act('start'), [unit, 'move']);
    strict_1.default.deepEqual(await has(w, unit), [rent.id]);
    const result = await w.confirm(RENT, 'close', await w.review(RENT, rent.id, 'close'));
    strict_1.default.equal(await w.state(RENT, rent.id), 'closed');
    strict_1.default.equal(await w.state(LOADER, unit), 'out');
    strict_1.default.deepEqual(await has(w, unit), [], 'a closed rent has its loader for ever');
    strict_1.default.match(said(result), new RegExp(RULE.replace('.', '\\.'), 'u'));
    strict_1.default.match(said(result), /this record no longer has the linked one/u);
    // Whoever may brings it back by hand, once its own rule is met.
    await edit(w, unit, { counted: 'yes' });
    await w.move(LOADER, unit, 'take_back');
    strict_1.default.equal(await w.state(LOADER, unit), 'available');
});
(0, node_test_1.default)('after an exchange every step of the list is about the loader the rent has now, and so are the warnings', async () => {
    const w = await shared();
    const paper = (await w.world.create(PAPER, { name: 'Paper C' }, {})).recordId;
    const first = await loader(w, 'Loader C1');
    const second = await loader(w, 'Loader C2', undefined, { paper });
    const third = await loader(w, 'Loader C3');
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent C', first);
    strict_1.default.deepEqual(await rent.act('start'), [first, 'move']);
    await rent.exchange(second);
    strict_1.default.equal(await w.state(LOADER, second), 'out');
    strict_1.default.match((await w.warnings(RENT, rent.id, 'settle')).join(' '), /Paper C/u, 'the warnings are of the loader that was given back');
    const reviewed = await w.review(RENT, rent.id, 'settle');
    strict_1.default.deepEqual(outcomes(reviewed), [
        [second, 'move'],
        [second, 'run'],
    ]);
    // Another exchange between the review and the yes: ask again.
    await rent.exchange(third);
    await strict_1.default.rejects(w.confirm(RENT, 'settle', reviewed), (error) => error.details?.reason === 'stale');
    await w.confirm(RENT, 'settle', await w.review(RENT, rent.id, 'settle'));
    strict_1.default.equal(await w.state(LOADER, third), 'available');
    strict_1.default.deepEqual([
        await services(w, 'Loader C1'),
        await services(w, 'Loader C2'),
        await services(w, 'Loader C3'),
    ], [0, 0, 1], 'the service is made for a loader the rent gave back');
    strict_1.default.deepEqual(await has(w, third), []);
});
(0, node_test_1.default)('a list that would make the next service while the last is open says so in the review, and nothing happens', async () => {
    const w = await shared();
    const unit = await loader(w, 'Loader D');
    await w.world.create(SERVICE, { name: 'Loader D' }, { loader: unit });
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent D', unit);
    strict_1.default.deepEqual(await rent.act('start'), [unit, 'move']);
    const { review, grant } = await w.review(RENT, rent.id, 'settle');
    strict_1.default.equal(grant, undefined, 'a yes that can never be carried out');
    strict_1.default.match((0, step_actions_js_1.stepActionLine)(review.actionLines[0], {
        kind: 'makeRecord',
        step: MAKE,
        target: 'Trailers Loader D',
        made: null,
        typeLabel: 'Trailers',
    }), /Make service: the last Services of this record is not finished yet\./u);
    strict_1.default.equal(await w.state(RENT, rent.id), 'on_hire');
    strict_1.default.deepEqual(await has(w, unit), [rent.id]);
    strict_1.default.equal(await services(w, 'Loader D'), 1);
});
(0, node_test_1.default)('a list of steps and the record the same action opens are one confirmation: all of it, or nothing', async () => {
    const w = await shared();
    const paper = (await w.world.create(PAPER, { name: 'Paper F' }, {})).recordId;
    const unit = await loader(w, 'Loader F', { ready: 'yes' });
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent F', unit, false, { paper });
    strict_1.default.deepEqual(await rent.act('start'), [unit, 'move']);
    const press = async () => w.confirm(RENT, 'write_off', await w.review(RENT, rent.id, 'write_off'));
    const stands = async () => [
        await w.state(RENT, rent.id),
        await w.state(LOADER, unit),
        await w.state(PAPER, paper),
        await services(w, 'Rent F'),
    ];
    await strict_1.default.rejects(press(), (error) => error.details?.message === RULE);
    strict_1.default.deepEqual(await stands(), ['on_hire', 'out', 'open', 0]);
    await edit(w, unit, { counted: 'yes' });
    const done = await press();
    strict_1.default.ok(done.opened, 'the record was left out without a word');
    strict_1.default.deepEqual(await stands(), ['written_off', 'available', 'passed', 1]);
});
(0, node_test_1.default)('a cancelled rent lets its loader go, also when the only step of its list is about something else', async () => {
    const w = await shared();
    const paper = (await w.world.create(PAPER, { name: 'Paper G' }, {})).recordId;
    const unit = await loader(w, 'Loader G');
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent G', unit, false, { paper });
    strict_1.default.deepEqual(await rent.act('start'), [unit, 'move']);
    await rent.cancel();
    strict_1.default.deepEqual(await has(w, unit), [rent.id]);
    await w.confirm(RENT, 'call_off', await w.review(RENT, rent.id, 'call_off'));
    strict_1.default.equal(await w.state(PAPER, paper), 'passed');
    strict_1.default.deepEqual(await has(w, unit), [], 'a cancelled rent keeps its loader');
});
(0, node_test_1.default)('a cancelled rent whose second step is about a loader that another rent has too can be confirmed', async () => {
    const w = await shared();
    const paper = (await w.world.create(PAPER, { name: 'Paper H' }, {})).recordId;
    const unit = await loader(w, 'Loader H');
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent H', unit, false, { paper });
    strict_1.default.deepEqual(await rent.act('start'), [unit, 'move']);
    const other = (await w.world.create(RENT, { name: 'Other H' }, { loader: unit })).recordId;
    await w.confirm(RENT, 'start', await w.review(RENT, other, 'start'));
    strict_1.default.deepEqual((await has(w, unit)).sort(), [rent.id, other].sort());
    await rent.cancel();
    const reviewed = await w.review(RENT, rent.id, 'give_up');
    strict_1.default.deepEqual(outcomes(reviewed), [
        [paper, 'move'],
        [unit, 'stillHeld'],
    ]);
    const why = await w.confirm(RENT, 'give_up', reviewed).then(() => null, (error) => error.details?.reason ?? '?');
    strict_1.default.equal(why, null, 'the first step let go of what the second is about');
    strict_1.default.deepEqual(await has(w, unit), [other]);
    strict_1.default.equal(await w.state(LOADER, unit), 'out');
});
(0, node_test_1.default)('a lower reading in the record a step opens refuses the whole step, and says that it was not recorded', async () => {
    const w = await shared();
    const paper = (await w.world.create(PAPER, { name: 'Paper I' }, {})).recordId;
    const unit = await loader(w, 'Loader I');
    const { recordId: last } = await w.world.create(SERVICE, {
        name: 'Last I',
        read_on: '2026-01-05',
        hours: '100',
        done_on: '2026-01-05',
    }, { loader: unit });
    await w.move(SERVICE, last, 'finish');
    const rent = await (0, booking_edges_exchange_js_1.booked)(w, RENT, 'Rent I', unit, false, { paper });
    await w.world.invoke(`${RENT}_update`, {
        recordId: rent.id,
        expectedRevision: (await w.world.read(RENT, rent.id)).revision,
        patch: {
            [field(`${RENT}_read_on`)]: '2026-01-06',
            [field(`${RENT}_hours`)]: '50',
        },
    });
    strict_1.default.deepEqual(await rent.act('start'), [unit, 'move']);
    await strict_1.default.rejects(w
        .review(RENT, rent.id, 'write_off')
        .then((reviewed) => w.confirm(RENT, 'write_off', reviewed)), (error) => {
        strict_1.default.match(error.message, /^Write off was not recorded, because it also opens a Services record and that was refused\. .*Hours.* Nothing was changed\.$/u);
        return true;
    });
    strict_1.default.equal(await w.state(RENT, rent.id), 'on_hire');
    strict_1.default.equal(await services(w, 'Rent I'), 0);
});
