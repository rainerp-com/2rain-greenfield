"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-585 (estimate 120 s)
/**
 * RECORD-FOLLOWS-1 beside what was there: an action that does steps, a step
 * that makes the very record, a first record that a step moves, one that is
 * archived and restored, and a duplicate that is merged away.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const record_follows_world_js_1 = require("../helpers/record-follows-world.js");
const J12 = '2031-06-12';
/** Agreeing a repair presses its own button as a step; finishing a Sheet
 * paints the unit it names. */
const chain = () => [
    ...(0, record_follows_fixture_js_1.followChain)(),
    {
        kind: 'addLinkedStep',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'repair'),
        action: 'Agree',
        operation: (0, record_follows_fixture_js_1.generate)('repair', 'test'),
    },
    {
        kind: 'addRecordType',
        label: 'Sheet',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'sheet'),
        label: 'Unit',
        target: (0, record_follows_fixture_js_1.id)('entity', 'unit'),
        required: false,
    },
    {
        kind: 'declareLifecycle',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'sheet'),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
        transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
    },
    {
        kind: 'addLinkedStep',
        entity: (0, record_follows_fixture_js_1.id)('entity', 'sheet'),
        action: 'Finish',
        link: (0, record_follows_fixture_js_1.id)('relation', 'sheet_unit'),
        operation: (0, record_follows_fixture_js_1.act)('unit', 'paint'),
    },
];
(0, node_test_1.default)('a record that follows, beside steps, the archive and a merge', (t) => (0, record_follows_world_js_1.followsWorld)(async (w) => {
    await t.test('a step made it already: one record', async () => {
        const repair = await w.add('repair', { name: 'T1', promised: J12 });
        await w.pressSteps('repair', repair.recordId, 'agree');
        strict_1.default.deepEqual(await w.plan('test', repair.recordId), [
            `planned ${J12}`,
        ]);
    });
    await t.test('a first record that another one’s action moves is followed too', async () => {
        const unit = await w.add('unit', { name: 'T2' });
        const sheet = await w.add('sheet', { name: 'S2' }, { unit: unit.recordId });
        const done = await w.pressSteps('sheet', sheet.recordId, 'finish');
        strict_1.default.deepEqual(done.read, ['Assembly is planned (Unit “T2”).']);
        strict_1.default.deepEqual(await w.plan('assembly', unit.recordId), [
            'planned null',
        ]);
    });
    await t.test('archived it waits for its follower; restored with its stage it is needed again', async () => {
        const unit = await w.add('unit', { name: 'T3' });
        await w.move('unit', unit.recordId, 'paint');
        const [job] = await w.following('assembly', unit.recordId);
        const at = async (type, record) => ({
            recordId: record,
            expectedRevision: (await w.stored(type, record)).revision,
        });
        await strict_1.default.rejects(w.press((0, record_follows_fixture_js_1.id)('operation', 'unit_archive'), await at('unit', unit.recordId)));
        await w.press((0, record_follows_fixture_js_1.id)('operation', 'assembly_archive'), await at('assembly', job.recordId));
        const gone = await w.press((0, record_follows_fixture_js_1.id)('operation', 'unit_archive'), await at('unit', unit.recordId));
        const back = await w.press((0, record_follows_fixture_js_1.id)('operation', 'unit_restore'), {
            recordId: unit.recordId,
            expectedRevision: gone.revision,
        });
        strict_1.default.deepEqual(back.read, ['Assembly is planned (Unit “T3”).']);
        strict_1.default.equal((await w.following('assembly', unit.recordId)).length, 1);
    });
    await t.test('a duplicate whose follower stands is not merged away', async () => {
        const [one, two] = [
            await w.add('unit', { name: 'T4' }),
            await w.add('unit', { name: 'T4 again' }),
        ];
        await w.move('unit', two.recordId, 'paint');
        const answer = await w.as('manager', (view) => w.app.runtime.recordMerges.preview(view, {
            entityId: (0, record_follows_fixture_js_1.id)('entity', 'unit'),
            duplicateId: two.recordId,
            keepId: one.recordId,
            company: agent_world_js_1.COMPANY,
        }));
        strict_1.default.match(JSON.stringify(answer), /ssembly/u);
        strict_1.default.ok(!('token' in answer), JSON.stringify(answer));
    });
}, 'record-follows-steps', (0, record_follows_fixture_js_1.followsRelease)(chain())));
