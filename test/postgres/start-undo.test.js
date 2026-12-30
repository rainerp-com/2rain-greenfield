"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-640 (estimate 120 s)
/**
 * START-UNDO-1 on PostgreSQL: one press makes three jobs from a quote of
 * 2,400.00 + 1,500.00 + 700.00, and one yes takes them back, all or none.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const start_undo_fixture_js_1 = require("../helpers/start-undo-fixture.js");
const start_undo_world_js_1 = require("../helpers/start-undo-world.js");
const PHASES = [
    ['North', '2400.00'],
    ['South', '1500.00'],
    ['Notes', '700.00'],
];
(0, node_test_1.default)('one yes takes back all that a press made, or nothing', (t) => (0, start_undo_world_js_1.startUndoWorld)(async (w) => {
    const { UNDO } = w;
    const held = (rest) => `Undo this start: something has happened with what this press made, so none of it is taken back. ${rest}`;
    await t.test('three jobs untouched: read, undone, pressed again', async () => {
        const q = await w.quote('Q1', PHASES);
        await w.startJobs(q.recordId);
        strict_1.default.deepEqual(await w.stages(q.phases), [
            'Q1 North new',
            'Q1 South new',
            'Q1 Notes new',
        ]);
        const shown = await w.review('quote', q.recordId, UNDO.jobs);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.deepEqual(shown.rows, [
            ['Job', 'Q1 North', 'nothing'],
            ['Job', 'Q1 Notes', 'nothing'],
            ['Job', 'Q1 South', 'nothing'],
        ]);
        strict_1.default.equal(await w.undo('quote', q.recordId, UNDO.jobs), 'Undone: 3 records are called off.');
        strict_1.default.deepEqual(await w.stages(q.phases), [
            'Q1 North cancelled',
            'Q1 South cancelled',
            'Q1 Notes cancelled',
        ]);
        await w.startJobs(q.recordId);
        const stood = (await w.stages(q.phases)).filter((s) => s.endsWith('new'));
        strict_1.default.equal(stood.length, 3);
    });
    await t.test('half an hour on one job: refused as a whole, named', async () => {
        const q = await w.quote('Q2', PHASES);
        await w.startJobs(q.recordId);
        const [north] = await w.jobs(q.phases);
        await w.clock(north.recordId, 1800);
        strict_1.default.equal(await w.undo('quote', q.recordId, UNDO.jobs), held('Job “Q2 North” has 0.50 h clocked.'));
        strict_1.default.deepEqual(await w.stages(q.phases), [
            'Q2 North new',
            'Q2 South new',
            'Q2 Notes new',
        ]);
    });
    const three = async (name) => {
        const q = await w.quote(name, PHASES);
        await w.startJobs(q.recordId);
        const [north, south, notes] = await w.jobs(q.phases);
        return { ...q, north: north, south: south, notes: notes };
    };
    await t.test('what stands on each is named: a purchase, an edit, a move', async () => {
        const q = await three('Q3');
        await w.add('purchase', { name: 'P-1' }, { job: q.north.recordId });
        await w.edit('job', q.south.recordId, { note: 'call first' });
        await w.move('job', q.notes.recordId, 'start');
        strict_1.default.equal(await w.undo('quote', q.recordId, UNDO.jobs), held('Job “Q3 North” is named by Purchase “P-1”. Job “Q3 Notes” was moved on since. Job “Q3 South” was changed since.'));
        strict_1.default.deepEqual(await w.stages(q.phases), [
            'Q3 North new',
            'Q3 South new',
            'Q3 Notes under_way',
        ]);
    });
    await t.test('one called off by hand is said, the others are taken back', async () => {
        const q = await three('Q4');
        await w.move('job', q.south.recordId, 'cancel');
        const shown = await w.review('quote', q.recordId, UNDO.jobs);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.deepEqual(shown.rows.map(([, name, holds]) => `${name} ${holds}`), [
            'Q4 North nothing',
            'Q4 Notes nothing',
            'Q4 South is called off already',
        ]);
        strict_1.default.equal(await w.undo('quote', q.recordId, UNDO.jobs), 'Undone: 2 records are called off.');
        strict_1.default.equal(await w.undo('quote', q.recordId, UNDO.jobs), 'Undo this start: nothing that “Start jobs” made for this record still stands.');
    });
    await t.test('the yes is for what was read, with a reason, on the page', async () => {
        const q = await three('Q5');
        const shown = await w.review('quote', q.recordId, UNDO.jobs);
        strict_1.default.ok(shown?.kind === 'preview');
        const read = String(shown.carries?.read);
        strict_1.default.equal(await w.confirm('quote', q.recordId, UNDO.jobs, {
            read,
            reason: '  ',
        }), 'Say why it is undone. Nothing was undone.');
        strict_1.default.match(await w.confirm('quote', q.recordId, UNDO.jobs, { channel: 'API' }), /Read first what “Undo this start” takes back/u);
        await w.edit('job', q.north.recordId, { note: 'meanwhile' });
        strict_1.default.equal(await w.confirm('quote', q.recordId, UNDO.jobs, { read }), held('Job “Q5 North” was changed since.'));
        strict_1.default.equal((await w.stages(q.phases)).every((s) => s.endsWith('new')), true);
    });
    await t.test('sent twice it is done once; the reason is kept', async () => {
        const q = await three('Q6');
        const shown = await w.review('quote', q.recordId, UNDO.jobs);
        strict_1.default.ok(shown?.kind === 'preview');
        const again = {
            read: String(shown.carries?.read),
            key: '0f0f0f0f-0000-4000-8000-000000000006',
            reason: 'the customer called back',
            revision: (await w.stored('quote', q.recordId)).revision,
        };
        const said = 'Undone: 3 records are called off.';
        strict_1.default.equal(await w.confirm('quote', q.recordId, UNDO.jobs, again), said);
        strict_1.default.equal(await w.confirm('quote', q.recordId, UNDO.jobs, again), said);
        const { rows } = await w.admin.query(`SELECT count(*)::text AS n FROM platform.trust_business_change_documents
          WHERE record_id = $1 AND changes::text LIKE '%the customer called back%'`, [q.recordId]);
        strict_1.default.equal(rows[0].n, '1');
    });
    await t.test('two people at once: one undo, never half', async () => {
        const q = await three('Q7');
        const said = await Promise.all([
            w.undo('quote', q.recordId, UNDO.jobs),
            w.undo('quote', q.recordId, UNDO.jobs),
        ]);
        strict_1.default.equal(said.filter((one) => one === 'Undone: 3 records are called off.')
            .length, 1, said.join(' | '));
        for (let round = 0; round < 4; round++) {
            const r = await three(`R${String(round)}`);
            const [undone, moved] = await Promise.all([
                w.undo('quote', r.recordId, UNDO.jobs),
                w.move('job', r.north.recordId, 'start').then(() => 'moved', () => 'refused'),
            ]);
            const stages = (await w.stages(r.phases)).map((s) => s.split(' ').at(-1));
            strict_1.default.ok(undone.startsWith('Undone')
                ? moved === 'refused' && stages.every((s) => s === 'cancelled')
                : moved === 'moved' && stages.join() === 'under_way,new,new', `${undone} / ${moved} / ${stages.join()}`);
        }
    });
    await t.test('an action: all it made and what follows, and it goes back', async () => {
        const hire = await w.add('hire', { name: 'H1' });
        const all = async () => [
            (await w.stored('hire', hire.recordId)).values['northstar.app:derived_state_field.machine.custom_hire'],
            ...(await Promise.all(['delivery', 'pickup'].map((one) => w.standing(one, hire.recordId))))
                .flat()
                .map(({ stage }) => stage),
        ];
        await w.pressSteps('hire', hire.recordId, 'start_hire');
        const [delivery] = await w.standing('delivery', hire.recordId);
        const checks = () => w.standing('check', delivery.recordId);
        strict_1.default.equal((await checks()).length, 1);
        const shown = await w.review('hire', hire.recordId, UNDO.hire);
        strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
        strict_1.default.deepEqual(shown.rows.map(([type]) => type).sort(), [
            'Check',
            'Delivery',
            'Pickup',
        ]);
        strict_1.default.equal(await w.undo('hire', hire.recordId, UNDO.hire), 'Undone: 3 records are called off.');
        strict_1.default.deepEqual(await all(), [
            'northstar.app:state.custom_hire_quote',
            'cancelled',
            'cancelled',
        ]);
        strict_1.default.deepEqual((await checks()).map(({ stage }) => stage), ['cancelled']);
        await w.pressSteps('hire', hire.recordId, 'start_hire');
        const [, ...now] = await all();
        strict_1.default.deepEqual(now.sort(), ['cancelled', 'cancelled', 'new', 'new']);
        const fresh = (await w.standing('pickup', hire.recordId)).find(({ stage }) => stage === 'new');
        await w.move('pickup', fresh.recordId, 'start');
        strict_1.default.match(await w.undo('hire', hire.recordId, UNDO.hire), /Pickup “H1” was moved on since\./u);
        strict_1.default.equal((await all())[0], 'northstar.app:state.custom_hire_on_hire');
    });
    await t.test('one for each line; made by an action, not by the button', async () => {
        const intake = await w.add('intake', { name: 'I1' });
        for (const [at, name] of ['Belt', 'Lamp'].entries())
            await w.add('intake_lines', { line_number: String(at + 1), name }, { parent: intake.recordId });
        await w.button('intake', intake.recordId, (0, start_undo_fixture_js_1.op)('intake_fix_generate'));
        strict_1.default.equal(await w.undo('intake', intake.recordId, UNDO.fixes), 'Undone: 2 records are called off.');
        await w.button('intake', intake.recordId, (0, start_undo_fixture_js_1.op)('intake_fix_generate'));
    });
    await t.test('the own button of a phase, with its lines', async () => {
        const q = await w.quote('Q8', PHASES.slice(0, 1));
        const [phase] = q.phases;
        await w.button('phase', phase, (0, start_undo_fixture_js_1.op)('phase_job_generate'));
        const [job] = await w.jobs(q.phases);
        strict_1.default.equal(await w.undo('phase', phase, UNDO.job), 'Undone: 1 record is called off.');
        await w.button('phase', phase, (0, start_undo_fixture_js_1.op)('phase_job_generate'));
        const next = (await w.jobs(q.phases)).find((one) => one.recordId !== job.recordId);
        await w.add('job_lines', { line_number: '2', task: 'more' }, { parent: next.recordId });
        strict_1.default.match(await w.undo('phase', phase, UNDO.job), /Job “Q8 North” was given more lines\./u);
    });
}));
