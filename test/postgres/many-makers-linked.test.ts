// postgres-suite: postgres-287 (estimate 109 s)
/**
 * MANY-MAKERS-1 (b) on PostgreSQL: one press on a project makes one job for
 * each approved phase that has none, all or none, by name first. The button
 * on a phase itself and this one share one record of what was made.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';

import {
  linkedTypes,
  makeJob,
  makeJobs,
  manyMakersDesign,
} from '../helpers/many-makers-fixture.js';
import {
  sharedManyMakers,
  type ManyMakersWorld,
} from '../helpers/many-makers-world.js';

const DESIGN = [
  ...manyMakersDesign(),
  { kind: 'changeSet', patches: linkedTypes() },
  makeJobs(),
  makeJob(),
];

const shared = sharedManyMakers('many-makers-linked', DESIGN);
let w: ManyMakersWorld;
before(async () => {
  w = await shared.open();
});
after(() => shared.close());
const names = async (phases: readonly string[]) =>
  (await w.jobs(phases)).map(({ name }) => name);

test('by name first, then all of them, then the missing ones', async () => {
  const { id, phases } = await w.project('Hall', ['Roof', 'Floor', 'Doors']);
  const planned = await w.phase('Paint', id, true);
  const shown = await w.review(id);
  assert.deepEqual(shown, {
    kind: 'preview',
    summary:
      'Confirm makes 3 records, one for each linked record below: all of them, or none when one is refused. A linked record that has one already is left out.',
    columns: ['Made for', 'Lines copied'],
    rows: [
      ['Doors', '1'],
      ['Floor', '1'],
      ['Roof', '1'],
    ],
  });
  const made = await w.said(w.pressOn('project', id));
  assert.equal(made.raised.length, 3);
  assert.deepEqual(made.notes, ['Made 3, one for each linked record.']);
  assert.deepEqual(
    (await w.jobs(phases)).map(({ name, site, project }) => [
      name,
      site,
      project,
    ]),
    ['Doors', 'Floor', 'Roof'].map((name) => [name, 'Hall site', id]),
  );
  assert.deepEqual(await names([planned]), []);
  const again = /Make jobs: there is nothing to make/u;
  assert.equal(
    await w.refusal(w.pressOn('project', id)),
    'Make jobs: there is nothing to make. It looks for each “Phase” linked to this record that is Approved and has no “Job” yet. There is none here.',
  );
  assert.match(JSON.stringify(await w.review(id)), again);
  // One added, one job made by hand: only the missing one is made.
  const later = await w.phase('Stairs', id);
  const byHand = await w.phase('Garden', id);
  await w.world.create(
    'custom_job',
    { name: 'Garden, by hand' },
    { phase: byHand },
  );
  await w.pressOn('project', id);
  assert.deepEqual(await names([later, byHand]), ['Garden, by hand', 'Stairs']);
});

test('the phase’s own button and the project’s press: one job, either way', async () => {
  const { id, phases } = await w.project('Barn', ['B1', 'B2']);
  await w.pressOn('phase', phases[0]!);
  await w.pressOn('project', id);
  const jobs = await w.jobs(phases);
  assert.deepEqual(
    jobs.map(({ name, steps }) => [name, steps]),
    [
      ['B1', 1],
      ['B2', 1],
    ],
  );
  for (const phase of phases)
    assert.match(
      await w.refusal(w.pressOn('phase', phase)),
      /this record already raised one/u,
    );
  // Its link back is cleared: the store still knows.
  await w.pool.query(
    `UPDATE ${w.table('job')} SET ${w.link('job_phase')}=NULL WHERE record_id=$1`,
    [jobs[1]!.id],
  );
  assert.match(await w.refusal(w.pressOn('project', id)), /nothing to make/u);
  assert.match(JSON.stringify(await w.review(id)), /nothing to make/u);
  assert.match(
    await w.refusal(w.pressOn('phase', phases[1]!)),
    /this record already raised one/u,
  );
});

test('taken away, it is made once more; the first cannot come back beside it', async () => {
  const { id, phases } = await w.project('Shed', ['S1']);
  await w.pressOn('project', id);
  const [first] = await w.jobs(phases);
  await w.dropRequest(first!.id, 'job');
  await w.pressOn('phase', phases[0]!);
  assert.notEqual(
    await w.refusal(w.archive('job', first!.id, true)),
    'accepted',
  );
  assert.equal((await w.jobs(phases)).length, 1);
  const [second] = await w.jobs(phases);
  assert.notEqual(second!.id, first!.id);
});

test('the same press again answers with what it made', async () => {
  const { id, phases } = await w.project('Quay', ['Q1', 'Q2']);
  const key = randomUUID();
  const at = await w.revision('project', id);
  const first = await w.said(w.pressOn('project', id, key, at));
  await w.invoke('custom_phase_action_drop', {
    recordId: phases[0]!,
    expectedRevision: await w.revision('phase', phases[0]!),
  });
  const again = await w.said(w.pressOn('project', id, key, at));
  assert.deepEqual([...again.raised].sort(), [...first.raised].sort());
  assert.equal(again.raised.length, 2);
  assert.equal(await w.review(id, key), null);
  assert.equal((await w.jobs(phases)).length, 2);
});

test('everybody at once: one job for each phase', async () => {
  for (let round = 0; round < 4; round += 1) {
    const { id, phases } = await w.project(`Race ${String(round)}`, [
      'R1',
      'R2',
      'R3',
    ]);
    const at = await w.revision('project', id);
    const pressed = await Promise.allSettled([
      w.pressOn('project', id, randomUUID(), at),
      ...phases.map((phase) => w.pressOn('phase', phase)),
      w.pressOn('project', id, randomUUID(), at),
    ]);
    assert.ok(pressed.some(({ status }) => status === 'fulfilled'));
    await w.refusal(w.pressOn('project', id));
    assert.deepEqual(await names(phases), ['R1', 'R2', 'R3']);
  }
});

test('a phase that leaves the stage at that moment stops the press, or is made whole', async () => {
  const { id, phases } = await w.project('Move', ['M1', 'M2']);
  const at = await w.revision('phase', phases[0]!);
  const [press, drop] = await Promise.allSettled([
    w.pressOn('project', id),
    w.invoke('custom_phase_action_drop', {
      recordId: phases[0]!,
      expectedRevision: at,
    }),
  ]);
  const made = (await names(phases)).length;
  assert.equal(drop.status, 'fulfilled');
  assert.equal(made, press.status === 'fulfilled' ? made : 0);
  assert.ok([0, 1, 2].includes(made));
  // It leaves after the press has read it and before it is held.
  const { id: other, phases: two } = await w.project('Late', ['L1', 'L2']);
  const [late] = await w.heldAt(
    w.keyOf('northstar.docgen', two[0]!),
    1,
    () => [w.pressOn('project', other)],
    () =>
      w.invoke('custom_phase_action_drop', {
        recordId: two[0]!,
        expectedRevision: 2,
      }),
  );
  assert.deepEqual(
    await names(two),
    [],
    'a job was made for a phase that left its stage',
  );
  assert.match(
    String((late as PromiseRejectedResult).reason),
    /Something changed on one of the linked records\. Look at them again and press once more; nothing was made\./u,
  );
  await w.pressOn('project', other);
  assert.deepEqual(await names(two), ['L2']);
});

test('one made by hand meanwhile stops the press', async () => {
  const { id, phases } = await w.project('Hand', ['H1', 'H2']);
  const [press] = await w.heldAt(
    w.keyOf('northstar.docgen', phases[0]!),
    1,
    () => [w.pressOn('project', id)],
    () =>
      w.world.create('custom_job', { name: 'By hand' }, { phase: phases[0]! }),
  );
  assert.deepEqual(
    await names(phases),
    ['By hand'],
    'a second job was made beside the one made by hand',
  );
  assert.match(
    String((press as PromiseRejectedResult).reason),
    /Something changed on one of the linked records\./u,
  );
  await w.pressOn('project', id);
  assert.deepEqual(await names(phases), ['By hand', 'H2']);
});

test('one refused, none made', async () => {
  // The first by name is fine; the second has no name to copy.
  const { id, phases } = await w.project('Whole', ['A one', 'W2']);
  await w.pool.query(
    `UPDATE ${w.table('phase')} SET ${w.col('phase_name')}='' WHERE record_id=$1`,
    [phases[1]!],
  );
  assert.match(
    await w.refusal(w.pressOn('project', id)),
    /^a record with no title: required operation input field is blank$/u,
    'a press that could not make all of them did not say so',
  );
  assert.deepEqual(await names(phases), []);
});

test('one of another company is counted, never named, and gets none', async () => {
  const { id, phases } = await w.project('Two', ['T1']);
  phases.push(await w.phase('T2', id, false, false));
  await w.toAnotherCompany('phase', phases[1]!);
  assert.deepEqual(
    (await w.linkedNow(id)).map((row) => [row.id, row.own]).sort(),
    [
      [phases[0]!, true],
      [phases[1]!, false],
    ].sort(),
    'a record of another company was taken for one of this company',
  );
  const shown = await w.review(id);
  assert.ok(shown?.kind === 'preview');
  assert.deepEqual(shown.rows, [['T1', '1']]);
  assert.match(
    shown.summary,
    /1 more you may not see: nothing is made for it\.$/u,
  );
  const { notes } = await w.said(w.pressOn('project', id));
  assert.deepEqual(notes, [
    'Made 1, one for each linked record.',
    '1 more you may not see: nothing is made for it.',
  ]);
  assert.deepEqual(await names(phases), ['T1']);
  assert.match(
    await w.refusal(w.pressOn('project', id)),
    /nothing was made\. There is 1 linked record without one that you may not see\./u,
  );
});

test('who may not read phases is told how many, and makes none', async () => {
  const { id, phases } = await w.project('Closed', ['C1', 'C2']);
  await w.without('northstar.app:permission.custom_phase_read', async () => {
    assert.match(
      await w.refusal(w.pressOn('project', id)),
      /There are 2 linked records without one that you may not see\. Ask somebody who may\./u,
    );
    assert.doesNotMatch(JSON.stringify(await w.review(id)), /C1|C2/u);
  });
  assert.deepEqual(await names(phases), []);
});

test('fifty are made in one press, fifty-one are refused', async () => {
  const { id, phases } = await w.project('Many', ['N 01']);
  await w.copyPhase(phases[0]!, 50);
  assert.match(
    await w.refusal(w.pressOn('project', id)),
    /^Make jobs: 51 linked records have none yet, and one press makes at most 50\. Nothing was made\./u,
  );
  assert.match(JSON.stringify(await w.review(id)), /at most 50/u);
  await w.pressOn('phase', phases[0]!);
  const began = performance.now();
  const { raised } = await w.said(w.pressOn('project', id));
  assert.equal(raised.length, 50);
  assert.ok(performance.now() - began < 20_000, 'fifty take too long');
});

test('over five hundred linked records are refused, none left out unsaid', async () => {
  const { id, phases } = await w.project('Endless', ['N 01']);
  await w.copyPhase(phases[0]!, 510);
  const job = await w.world.create('custom_job', { name: 'Forgotten' });
  await w.forgetLinks(480, id, job.recordId);
  const said =
    /More than 500 linked records have none yet, and one press makes at most 50\. Nothing was made\./u;
  assert.match(await w.refusal(w.pressOn('project', id)), said);
  assert.match(JSON.stringify(await w.review(id)), said);
});
