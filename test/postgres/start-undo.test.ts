// postgres-suite: postgres-594 (estimate 120 s)
/**
 * START-UNDO-1 on PostgreSQL: one press makes three jobs from a quote of
 * 2,400.00 + 1,500.00 + 700.00, and one yes takes them back, all or none.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { op } from '../helpers/start-undo-fixture.js';
import { startUndoWorld } from '../helpers/start-undo-world.js';

const PHASES = [
  ['North', '2400.00'],
  ['South', '1500.00'],
  ['Notes', '700.00'],
] as const;

test('one yes takes back all that a press made, or nothing', (t) =>
  startUndoWorld(async (w) => {
    const { UNDO } = w;
    await t.test(
      'three jobs untouched: read, undone, pressed again',
      async () => {
        const q = await w.quote('Q1', PHASES);
        await w.startJobs(q.recordId);
        assert.deepEqual(await w.stages(q.phases), [
          'Q1 North new',
          'Q1 South new',
          'Q1 Notes new',
        ]);
        const shown = await w.review('quote', q.recordId, UNDO.jobs);
        assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
        assert.deepEqual(shown.rows, [
          ['Job', 'Q1 North', 'nothing'],
          ['Job', 'Q1 Notes', 'nothing'],
          ['Job', 'Q1 South', 'nothing'],
        ]);
        assert.equal(
          await w.undo('quote', q.recordId, UNDO.jobs),
          'Undone: 3 records are called off.',
        );
        assert.deepEqual(await w.stages(q.phases), [
          'Q1 North cancelled',
          'Q1 South cancelled',
          'Q1 Notes cancelled',
        ]);
        await w.startJobs(q.recordId);
        const stood = (await w.stages(q.phases)).filter((s) =>
          s.endsWith('new'),
        );
        assert.equal(stood.length, 3);
      },
    );
    await t.test(
      'half an hour on one job: refused as a whole, named',
      async () => {
        const q = await w.quote('Q2', PHASES);
        await w.startJobs(q.recordId);
        const [north] = await w.jobs(q.phases);
        await w.clock(north!.recordId, 1800);
        assert.equal(
          await w.undo('quote', q.recordId, UNDO.jobs),
          'Undo this start: something has happened with one of the records this press made, so none of them is taken back. Job “Q2 North” has 0.50 h clocked.',
        );
        assert.deepEqual(await w.stages(q.phases), [
          'Q2 North new',
          'Q2 South new',
          'Q2 Notes new',
        ]);
      },
    );
    const three = async (name: string) => {
      const q = await w.quote(name, PHASES);
      await w.startJobs(q.recordId);
      const [north, south, notes] = await w.jobs(q.phases);
      return { ...q, north: north!, south: south!, notes: notes! };
    };
    const held = (rest: string) =>
      `Undo this start: something has happened with ${rest}`;
    await t.test(
      'what stands on each is named: a purchase, an edit, a move',
      async () => {
        const q = await three('Q3');
        await w.add('purchase', { name: 'P-1' }, { job: q.north.recordId });
        await w.edit('job', q.south.recordId, { note: 'call first' });
        await w.move('job', q.notes.recordId, 'start');
        assert.equal(
          await w.undo('quote', q.recordId, UNDO.jobs),
          held(
            'some of the records this press made, so none of them is taken back. Job “Q3 North” is named by Purchase “P-1”. Job “Q3 Notes” was moved on since. Job “Q3 South” was changed since.',
          ),
        );
        assert.deepEqual(await w.stages(q.phases), [
          'Q3 North new',
          'Q3 South new',
          'Q3 Notes under_way',
        ]);
      },
    );
    await t.test(
      'one called off by hand is said, the others are taken back',
      async () => {
        const q = await three('Q4');
        await w.move('job', q.south.recordId, 'cancel');
        const shown = await w.review('quote', q.recordId, UNDO.jobs);
        assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
        assert.deepEqual(
          shown.rows.map(([, name, holds]) => `${name} ${holds}`),
          [
            'Q4 North nothing',
            'Q4 Notes nothing',
            'Q4 South is called off already',
          ],
        );
        assert.equal(
          await w.undo('quote', q.recordId, UNDO.jobs),
          'Undone: 2 records are called off.',
        );
        assert.equal(
          await w.undo('quote', q.recordId, UNDO.jobs),
          'Undo this start: nothing that “Start jobs” made for this record still stands.',
        );
      },
    );
    await t.test(
      'the yes is for what was read, with a reason, on the page',
      async () => {
        const q = await three('Q5');
        const shown = await w.review('quote', q.recordId, UNDO.jobs);
        assert.ok(shown?.kind === 'preview');
        const read = String(shown.carries?.read);
        assert.equal(
          await w.confirm('quote', q.recordId, UNDO.jobs, {
            read,
            reason: '  ',
          }),
          'Say why it is undone. Nothing was undone.',
        );
        assert.match(
          await w.confirm('quote', q.recordId, UNDO.jobs, { channel: 'API' }),
          /Read first what “Undo this start” takes back/u,
        );
        await w.edit('job', q.north.recordId, { note: 'meanwhile' });
        assert.equal(
          await w.confirm('quote', q.recordId, UNDO.jobs, { read }),
          held(
            'one of the records this press made, so none of them is taken back. Job “Q5 North” was changed since.',
          ),
        );
        assert.equal(
          (await w.stages(q.phases)).every((s) => s.endsWith('new')),
          true,
        );
      },
    );
    await t.test('sent twice it is done once; the reason is kept', async () => {
      const q = await three('Q6');
      const shown = await w.review('quote', q.recordId, UNDO.jobs);
      assert.ok(shown?.kind === 'preview');
      const again = {
        read: String(shown.carries?.read),
        key: '0f0f0f0f-0000-4000-8000-000000000006',
        reason: 'the customer called back',
        revision: (await w.stored('quote', q.recordId)).revision,
      };
      const said = 'Undone: 3 records are called off.';
      assert.equal(
        await w.confirm('quote', q.recordId, UNDO.jobs, again),
        said,
      );
      assert.equal(
        await w.confirm('quote', q.recordId, UNDO.jobs, again),
        said,
      );
      const { rows } = await w.admin.query<{ n: string }>(
        `SELECT count(*)::text AS n FROM platform.trust_business_change_documents
          WHERE record_id = $1 AND changes::text LIKE '%the customer called back%'`,
        [q.recordId],
      );
      assert.equal(rows[0]!.n, '1');
    });
    await t.test('two people at once: one undo, never half', async () => {
      const q = await three('Q7');
      const said = await Promise.all([
        w.undo('quote', q.recordId, UNDO.jobs),
        w.undo('quote', q.recordId, UNDO.jobs),
      ]);
      assert.equal(
        said.filter((one) => one === 'Undone: 3 records are called off.')
          .length,
        1,
        said.join(' | '),
      );
      for (let round = 0; round < 4; round++) {
        const r = await three(`R${String(round)}`);
        const [undone, moved] = await Promise.all([
          w.undo('quote', r.recordId, UNDO.jobs),
          w.move('job', r.north.recordId, 'start').then(
            () => 'moved',
            () => 'refused',
          ),
        ]);
        const stages = (await w.stages(r.phases)).map((s) =>
          s.split(' ').at(-1),
        );
        assert.ok(
          undone.startsWith('Undone')
            ? moved === 'refused' && stages.every((s) => s === 'cancelled')
            : moved === 'moved' && stages.join() === 'under_way,new,new',
          `${undone} / ${moved} / ${stages.join()}`,
        );
      }
    });
    await t.test(
      'an action: all it made and what follows, and it goes back',
      async () => {
        const hire = await w.add('hire', { name: 'H1' });
        const all = async () => [
          (await w.stored('hire', hire.recordId)).values[
            'northstar.app:derived_state_field.machine.custom_hire'
          ],
          ...(
            await Promise.all(
              ['delivery', 'pickup'].map((one) =>
                w.standing(one, hire.recordId),
              ),
            )
          )
            .flat()
            .map(({ stage }) => stage),
        ];
        await w.pressSteps('hire', hire.recordId, 'start_hire');
        const [delivery] = await w.standing('delivery', hire.recordId);
        const checks = () => w.standing('check', delivery!.recordId);
        assert.equal((await checks()).length, 1);
        const shown = await w.review('hire', hire.recordId, UNDO.hire);
        assert.equal(shown?.kind, 'preview', JSON.stringify(shown));
        assert.deepEqual(shown.rows.map(([type]) => type).sort(), [
          'Check',
          'Delivery',
          'Pickup',
        ]);
        assert.equal(
          await w.undo('hire', hire.recordId, UNDO.hire),
          'Undone: 3 records are called off.',
        );
        assert.deepEqual(await all(), [
          'northstar.app:state.custom_hire_quote',
          'cancelled',
          'cancelled',
        ]);
        assert.deepEqual(
          (await checks()).map(({ stage }) => stage),
          ['cancelled'],
        );
        await w.pressSteps('hire', hire.recordId, 'start_hire');
        const [, ...now] = await all();
        assert.deepEqual(now.sort(), ['cancelled', 'cancelled', 'new', 'new']);
        const fresh = (await w.standing('pickup', hire.recordId)).find(
          ({ stage }) => stage === 'new',
        );
        await w.move('pickup', fresh!.recordId, 'start');
        assert.match(
          await w.undo('hire', hire.recordId, UNDO.hire),
          /Pickup “H1” was moved on since\./u,
        );
        assert.equal(
          (await all())[0],
          'northstar.app:state.custom_hire_on_hire',
        );
      },
    );
    await t.test(
      'one for each line; made by an action, not by the button',
      async () => {
        const intake = await w.add('intake', { name: 'I1' });
        for (const [at, name] of ['Belt', 'Lamp'].entries())
          await w.add(
            'intake_lines',
            { line_number: String(at + 1), name },
            { parent: intake.recordId },
          );
        await w.button('intake', intake.recordId, op('intake_fix_generate'));
        assert.equal(
          await w.undo('intake', intake.recordId, UNDO.fixes),
          'Undone: 2 records are called off.',
        );
        await w.button('intake', intake.recordId, op('intake_fix_generate'));
      },
    );
    await t.test('the own button of a phase, with its lines', async () => {
      const q = await w.quote('Q8', PHASES.slice(0, 1));
      const [phase] = q.phases;
      await w.button('phase', phase!, op('phase_job_generate'));
      const [job] = await w.jobs(q.phases);
      assert.equal(
        await w.undo('phase', phase!, UNDO.job),
        'Undone: 1 record is called off.',
      );
      await w.button('phase', phase!, op('phase_job_generate'));
      const next = (await w.jobs(q.phases)).find(
        (one) => one.recordId !== job!.recordId,
      );
      await w.add(
        'job_lines',
        { line_number: '2', task: 'more' },
        { parent: next!.recordId },
      );
      assert.match(
        await w.undo('phase', phase!, UNDO.job),
        /was given more lines/u,
      );
    });
  }));
