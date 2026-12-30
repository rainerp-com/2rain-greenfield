"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-658 (estimate 90 s)
/**
 * BATCH-276, START-UNDO-1 beside RECORD-FOLLOWS-2: two buttons make the same
 * type for one hire, told apart by a choice: a delivery and a collection. The
 * undo of the one leaves what the other made.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const start_undo_fixture_js_1 = require("../helpers/start-undo-fixture.js");
const start_undo_world_js_1 = require("../helpers/start-undo-world.js");
const option = (name) => (0, record_follows_fixture_js_1.id)('option', `trip_direction_${name}`);
const OUT = (0, start_undo_fixture_js_1.op)('hire_trip_generate');
const BACK = (0, start_undo_fixture_js_1.op)('hire_trip_as_custom_trip_direction_back_generate');
const UNDO_OUT = (0, start_undo_fixture_js_1.op)('hire_undo_hire_trip_generate_generate');
const UNDO_BACK = (0, start_undo_fixture_js_1.op)('hire_undo_hire_trip_as_custom_trip_direction_back_generate_generate');
const trips = () => [
    (0, start_undo_fixture_js_1.type)('Trip', [
        { label: 'Direction', type: 'choice', options: ['Out', 'Back'] },
    ]),
    {
        kind: 'addLink',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'trip'),
        label: 'Hire',
        target: (0, record_follows_fixture_js_1.id)('entity', 'hire'),
        required: false,
    },
    {
        kind: 'declareLifecycle',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'trip'),
        initial: 'Planned',
        states: [
            { label: 'Planned' },
            { label: 'Under way', role: 'inProgress' },
            { label: 'Called off', role: 'blocked' },
        ],
        transitions: [
            { label: 'Start', from: 'Planned', to: 'Under way' },
            { label: 'Call off', from: 'Planned', to: 'Called off', cancels: true },
        ],
    },
    (0, start_undo_fixture_js_1.button)('Plan delivery trip', 'hire', 'trip'),
    (0, start_undo_fixture_js_1.button)('Plan collection trip', 'hire', 'trip', {
        mark: {
            field: (0, record_follows_fixture_js_1.id)('field', 'trip_direction'),
            option: option('back'),
            first: option('out'),
        },
    }),
    (0, start_undo_fixture_js_1.undo)('hire', 'hire_trip_generate', undefined, 'Undo delivery trip'),
    (0, start_undo_fixture_js_1.undo)('hire', 'hire_trip_as_custom_trip_direction_back_generate', undefined, 'Undo collection trip'),
];
(0, node_test_1.default)('two buttons of one type: the undo of the one leaves the other', { timeout: 600_000 }, (t) => (0, start_undo_world_js_1.startUndoWorld)(async (w) => {
    /** "out planned" for each trip of the hire, sorted. */
    const stands = async (hire) => (await Promise.all((await w.standing('trip', hire)).map(async ({ recordId, stage }) => `${String((await w.stored('trip', recordId)).values[(0, record_follows_fixture_js_1.id)('field', 'trip_direction')]).split('direction_')[1]} ${stage}`))).sort();
    const planned = async (name) => {
        const { recordId } = await w.add('hire', { name });
        await w.button('hire', recordId, OUT);
        await w.button('hire', recordId, BACK);
        strict_1.default.deepEqual(await stands(recordId), [
            'back planned',
            'out planned',
        ]);
        return recordId;
    };
    await t.test('the delivery is undone: the collection stays, and the other way round', async () => {
        const [one, two] = [await planned('H1'), await planned('H2')];
        const shown = await w.review('hire', one, UNDO_OUT);
        strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
        strict_1.default.equal(shown.rows.length, 1, JSON.stringify(shown.rows));
        strict_1.default.equal(await w.undo('hire', one, UNDO_OUT), 'Undone: 1 record is called off.');
        strict_1.default.deepEqual(await stands(one), [
            'back planned',
            'out called_off',
        ]);
        strict_1.default.equal(await w.undo('hire', two, UNDO_BACK), 'Undone: 1 record is called off.');
        strict_1.default.deepEqual(await stands(two), [
            'back called_off',
            'out planned',
        ]);
        // Pressed again it is planned again, and only that way.
        await w.button('hire', one, OUT);
        strict_1.default.deepEqual(await stands(one), [
            'back planned',
            'out called_off',
            'out planned',
        ]);
    });
    await t.test('the collection has begun: its undo is refused, the delivery’s is not held by it', async () => {
        const hire = await planned('H3');
        const trips = await w.standing('trip', hire);
        for (const { recordId } of trips)
            if ((await w.stored('trip', recordId)).values[(0, record_follows_fixture_js_1.id)('field', 'trip_direction')] === option('back'))
                await w.move('trip', recordId, 'start');
        strict_1.default.match(await w.undo('hire', hire, UNDO_BACK), /Trip “H3” was moved on since\./u);
        strict_1.default.deepEqual(await stands(hire), [
            'back under_way',
            'out planned',
        ]);
        strict_1.default.equal(await w.undo('hire', hire, UNDO_OUT), 'Undone: 1 record is called off.');
        strict_1.default.deepEqual(await stands(hire), [
            'back under_way',
            'out called_off',
        ]);
    });
}, 'batch-276-undo-choice', trips()));
