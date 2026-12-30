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
// postgres-suite: postgres-287 (estimate 109 s)
/**
 * MANY-MAKERS-1 (b) on PostgreSQL: one press on a project makes one job for
 * each approved phase that has none, all or none, by name first. The button
 * on a phase itself and this one share one record of what was made.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const many_makers_fixture_js_1 = require("../helpers/many-makers-fixture.js");
const many_makers_world_js_1 = require("../helpers/many-makers-world.js");
const DESIGN = [
    ...(0, many_makers_fixture_js_1.manyMakersDesign)(),
    { kind: 'changeSet', patches: (0, many_makers_fixture_js_1.linkedTypes)() },
    (0, many_makers_fixture_js_1.makeJobs)(),
    (0, many_makers_fixture_js_1.makeJob)(),
];
const shared = (0, many_makers_world_js_1.sharedManyMakers)('many-makers-linked', DESIGN);
let w;
(0, node_test_1.before)(async () => {
    w = await shared.open();
});
(0, node_test_1.after)(() => shared.close());
const names = async (phases) => (await w.jobs(phases)).map(({ name }) => name);
(0, node_test_1.default)('by name first, then all of them, then the missing ones', async () => {
    const { id, phases } = await w.project('Hall', ['Roof', 'Floor', 'Doors']);
    const planned = await w.phase('Paint', id, true);
    const shown = await w.review(id);
    strict_1.default.deepEqual(shown, {
        kind: 'preview',
        summary: 'Confirm makes 3 records, one for each linked record below: all of them, or none when one is refused. A linked record that has one already is left out.',
        columns: ['Made for', 'Lines copied'],
        rows: [
            ['Doors', '1'],
            ['Floor', '1'],
            ['Roof', '1'],
        ],
    });
    const made = await w.said(w.pressOn('project', id));
    strict_1.default.equal(made.raised.length, 3);
    strict_1.default.deepEqual(made.notes, ['Made 3, one for each linked record.']);
    strict_1.default.deepEqual((await w.jobs(phases)).map(({ name, site, project }) => [
        name,
        site,
        project,
    ]), ['Doors', 'Floor', 'Roof'].map((name) => [name, 'Hall site', id]));
    strict_1.default.deepEqual(await names([planned]), []);
    const again = /Make jobs: there is nothing to make/u;
    strict_1.default.match(await w.refusal(w.pressOn('project', id)), again);
    strict_1.default.match(JSON.stringify(await w.review(id)), again);
    // One added, one job made by hand: only the missing one is made.
    const later = await w.phase('Stairs', id);
    const byHand = await w.phase('Garden', id);
    await w.world.create('custom_job', { name: 'Garden, by hand' }, { phase: byHand });
    await w.pressOn('project', id);
    strict_1.default.deepEqual(await names([later, byHand]), ['Garden, by hand', 'Stairs']);
});
(0, node_test_1.default)('the phase’s own button and the project’s press: one job, either way', async () => {
    const { id, phases } = await w.project('Barn', ['B1', 'B2']);
    await w.pressOn('phase', phases[0]);
    await w.pressOn('project', id);
    const jobs = await w.jobs(phases);
    strict_1.default.deepEqual(jobs.map(({ name, steps }) => [name, steps]), [
        ['B1', 1],
        ['B2', 1],
    ]);
    for (const phase of phases)
        strict_1.default.match(await w.refusal(w.pressOn('phase', phase)), /this record already raised one/u);
    // Its link back is cleared: the store still knows.
    await w.pool.query(`UPDATE ${w.table('job')} SET ${w.link('job_phase')}=NULL WHERE record_id=$1`, [jobs[1].id]);
    strict_1.default.match(await w.refusal(w.pressOn('project', id)), /nothing to make/u);
    strict_1.default.match(JSON.stringify(await w.review(id)), /nothing to make/u);
    strict_1.default.match(await w.refusal(w.pressOn('phase', phases[1])), /this record already raised one/u);
});
(0, node_test_1.default)('taken away, it is made once more; the first cannot come back beside it', async () => {
    const { id, phases } = await w.project('Shed', ['S1']);
    await w.pressOn('project', id);
    const [first] = await w.jobs(phases);
    await w.dropRequest(first.id, 'job');
    await w.pressOn('phase', phases[0]);
    strict_1.default.notEqual(await w.refusal(w.archive('job', first.id, true)), 'accepted');
    strict_1.default.equal((await w.jobs(phases)).length, 1);
    const [second] = await w.jobs(phases);
    strict_1.default.notEqual(second.id, first.id);
});
(0, node_test_1.default)('the same press again answers with what it made', async () => {
    const { id, phases } = await w.project('Quay', ['Q1', 'Q2']);
    const key = (0, node_crypto_1.randomUUID)();
    const at = await w.revision('project', id);
    const first = await w.said(w.pressOn('project', id, key, at));
    await w.invoke('custom_phase_action_drop', {
        recordId: phases[0],
        expectedRevision: await w.revision('phase', phases[0]),
    });
    const again = await w.said(w.pressOn('project', id, key, at));
    strict_1.default.deepEqual([...again.raised].sort(), [...first.raised].sort());
    strict_1.default.equal(again.raised.length, 2);
    strict_1.default.equal(await w.review(id, key), null);
    strict_1.default.equal((await w.jobs(phases)).length, 2);
});
(0, node_test_1.default)('everybody at once: one job for each phase', async () => {
    for (let round = 0; round < 4; round += 1) {
        const { id, phases } = await w.project(`Race ${String(round)}`, [
            'R1',
            'R2',
            'R3',
        ]);
        const at = await w.revision('project', id);
        const pressed = await Promise.allSettled([
            w.pressOn('project', id, (0, node_crypto_1.randomUUID)(), at),
            ...phases.map((phase) => w.pressOn('phase', phase)),
            w.pressOn('project', id, (0, node_crypto_1.randomUUID)(), at),
        ]);
        strict_1.default.ok(pressed.some(({ status }) => status === 'fulfilled'));
        await w.refusal(w.pressOn('project', id));
        strict_1.default.deepEqual(await names(phases), ['R1', 'R2', 'R3']);
    }
});
(0, node_test_1.default)('a phase that leaves the stage at that moment stops the press, or is made whole', async () => {
    const { id, phases } = await w.project('Move', ['M1', 'M2']);
    const at = await w.revision('phase', phases[0]);
    const [press, drop] = await Promise.allSettled([
        w.pressOn('project', id),
        w.invoke('custom_phase_action_drop', {
            recordId: phases[0],
            expectedRevision: at,
        }),
    ]);
    const made = (await names(phases)).length;
    strict_1.default.equal(drop.status, 'fulfilled');
    strict_1.default.equal(made, press.status === 'fulfilled' ? made : 0);
    strict_1.default.ok([0, 1, 2].includes(made));
    // It leaves after the press has read it and before it is held.
    const { id: other, phases: two } = await w.project('Late', ['L1', 'L2']);
    const [late] = await w.heldAt(w.keyOf('northstar.docgen', two[0]), 1, () => [w.pressOn('project', other)], () => w.invoke('custom_phase_action_drop', {
        recordId: two[0],
        expectedRevision: 2,
    }));
    strict_1.default.deepEqual(await names(two), [], 'a job was made for a phase that left its stage');
    strict_1.default.match(String(late.reason), /Something changed on one of the linked records\. Look at them again and press once more; nothing was made\./u);
    await w.pressOn('project', other);
    strict_1.default.deepEqual(await names(two), ['L2']);
});
(0, node_test_1.default)('one made by hand meanwhile stops the press', async () => {
    const { id, phases } = await w.project('Hand', ['H1', 'H2']);
    const [press] = await w.heldAt(w.keyOf('northstar.docgen', phases[0]), 1, () => [w.pressOn('project', id)], () => w.world.create('custom_job', { name: 'By hand' }, { phase: phases[0] }));
    strict_1.default.deepEqual(await names(phases), ['By hand'], 'a second job was made beside the one made by hand');
    strict_1.default.match(String(press.reason), /Something changed on one of the linked records\./u);
    await w.pressOn('project', id);
    strict_1.default.deepEqual(await names(phases), ['By hand', 'H2']);
});
(0, node_test_1.default)('one refused, none made', async () => {
    // The first by name is fine; the second has no name to copy.
    const { id, phases } = await w.project('Whole', ['A one', 'W2']);
    await w.pool.query(`UPDATE ${w.table('phase')} SET ${w.col('phase_name')}='' WHERE record_id=$1`, [phases[1]]);
    strict_1.default.match(await w.refusal(w.pressOn('project', id)), /^a record with no title: required operation input field is blank$/u, 'a press that could not make all of them did not say so');
    strict_1.default.deepEqual(await names(phases), []);
});
(0, node_test_1.default)('one of another company is counted, never named, and gets none', async () => {
    const { id, phases } = await w.project('Two', ['T1']);
    phases.push(await w.phase('T2', id, false, false));
    await w.toAnotherCompany('phase', phases[1]);
    strict_1.default.deepEqual((await w.linkedNow(id)).map((row) => [row.id, row.own]).sort(), [
        [phases[0], true],
        [phases[1], false],
    ].sort(), 'a record of another company was taken for one of this company');
    const shown = await w.review(id);
    strict_1.default.ok(shown?.kind === 'preview');
    strict_1.default.deepEqual(shown.rows, [['T1', '1']]);
    strict_1.default.match(shown.summary, /1 more you may not see: nothing is made for it\.$/u);
    const { notes } = await w.said(w.pressOn('project', id));
    strict_1.default.deepEqual(notes, [
        'Made 1, one for each linked record.',
        '1 more you may not see: nothing is made for it.',
    ]);
    strict_1.default.deepEqual(await names(phases), ['T1']);
    strict_1.default.match(await w.refusal(w.pressOn('project', id)), /nothing was made\. There is 1 linked record without one that you may not see\./u);
});
(0, node_test_1.default)('who may not read phases is told how many, and makes none', async () => {
    const { id, phases } = await w.project('Closed', ['C1', 'C2']);
    await w.without('northstar.app:permission.custom_phase_read', async () => {
        strict_1.default.match(await w.refusal(w.pressOn('project', id)), /There are 2 linked records without one that you may not see\. Ask somebody who may\./u);
        strict_1.default.doesNotMatch(JSON.stringify(await w.review(id)), /C1|C2/u);
    });
    strict_1.default.deepEqual(await names(phases), []);
});
(0, node_test_1.default)('fifty are made in one press, fifty-one are refused', async () => {
    const { id, phases } = await w.project('Many', ['N 01']);
    await w.copyPhase(phases[0], 50);
    strict_1.default.match(await w.refusal(w.pressOn('project', id)), /^Make jobs: 51 linked records have none yet, and one press makes at most 50\. Nothing was made\./u);
    strict_1.default.match(JSON.stringify(await w.review(id)), /at most 50/u);
    await w.pressOn('phase', phases[0]);
    const began = performance.now();
    const { raised } = await w.said(w.pressOn('project', id));
    strict_1.default.equal(raised.length, 50);
    strict_1.default.ok(performance.now() - began < 20_000, 'fifty take too long');
});
(0, node_test_1.default)('over five hundred linked records are refused, none left out unsaid', async () => {
    const { id, phases } = await w.project('Endless', ['N 01']);
    await w.copyPhase(phases[0], 510);
    const job = await w.world.create('custom_job', { name: 'Forgotten' });
    await w.forgetLinks(480, id, job.recordId);
    const said = /More than 500 linked records have none yet, and one press makes at most 50\. Nothing was made\./u;
    strict_1.default.match(await w.refusal(w.pressOn('project', id)), said);
    strict_1.default.match(JSON.stringify(await w.review(id)), said);
});
