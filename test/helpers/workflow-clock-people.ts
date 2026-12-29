/**
 * START-1: who may set, pause and end the clock of a workflow, whose it is then,
 * "Start now", and what somebody of another company sees of it: nothing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import { CLOCK_STARTS_WORKFLOW } from '../../packages/canonical-model/src/clock-start.js';
import { writePicture } from '../../packages/canonical-model/src/picture.js';
import type { TrustedRequestContext } from '../../packages/runtime/src/request-context.js';
import { EVERY_DAY, type ClockDesk } from './workflow-clock-desk.js';

type Steps = Pick<TestContext, 'test'>;
const WORKFLOW = 'three-tallies';
const FORM = {
  days: 'worked',
  at: '18:30',
  late: 'start',
  overlap: 'skip',
} as const;

export async function clockPeopleScenarios(t: Steps, desk: ClockDesk) {
  const ada = await desk.approver();
  const opens = { may: [], opens: true } as const;
  const hand = await desk.somebody('Hand', {});
  const bea = await desk.somebody('Bea', opens, {});
  /** What the database says to a clock that is written past the form. */
  const written = async (person: TrustedRequestContext, more: object = {}) => {
    const scheduleId = randomUUID();
    try {
      await desk.schedules.save(person, {
        companyId: desk.company,
        scheduleId,
        kind: CLOCK_STARTS_WORKFLOW,
        rule: EVERY_DAY,
        payload: {
          starts: { kind: 'workflow', id: WORKFLOW },
          overlap: 'skip',
        },
        expectedRevision: 0,
        ...more,
      });
    } catch (error) {
      return (error as Error).message;
    }
    await desk.schedules.end(person, desk.company, scheduleId);
    return 'saved';
  };

  await t.test(
    'somebody of the company who looks after no workflow sees and sets none',
    async () => {
      assert.equal((await desk.list(hand)).size, 0);
      assert.equal(
        (await desk.press(hand, 'setClock', WORKFLOW, FORM)).said,
        'no button',
      );
      assert.equal(await written(hand), 'schedule.unavailable');
      // It opens Customize, and still is not whose workflow it is.
      assert.equal(await written(bea), 'schedule.unavailable');
    },
  );

  await t.test('a clock starts only what a clock may start', async () => {
    for (const payload of [
      { starts: { kind: 'workflow', id: 'no-such-one' }, overlap: 'skip' },
      { starts: { kind: 'routine', id: WORKFLOW }, overlap: 'skip' },
      { starts: { kind: 'workflow', id: WORKFLOW }, overlap: 'twice' },
    ])
      assert.equal(await written(ada, { payload }), 'schedule.startRefused');
  });

  await t.test('whoever customizes reads it as a picture', async () => {
    const live = (await desk.service.workflows()).find(
      ({ workflowId }) => workflowId === WORKFLOW,
    );
    assert.ok(live && 'picture' in live && live.picture);
    const { texts } = writePicture(live.picture, new Map(), () => '#');
    assert.ok(
      texts.includes('1. Reads Errand (list). Then 2.'),
      texts.join(' | '),
    );
    assert.ok(texts.includes('3. Looks at the time. Then it ends.'));
    assert.ok(texts.includes('Its clock comes due. Then 1.'));
  });

  await t.test('set on its row, in words, and it is hers', async () => {
    assert.equal(
      (await desk.list(ada)).get(WORKFLOW)?.when,
      'No clock is set.',
    );
    assert.match(
      (await desk.press(ada, 'setClock', WORKFLOW, { ...FORM, at: '7 pm' }))
        .said,
      /hours and minutes/u,
    );
    const key = randomUUID();
    const set = await desk.press(ada, 'setClock', WORKFLOW, FORM, key);
    assert.match(set.said, /The clock is set, and it is yours/u);
    assert.match(set.parts, /18:30/u);
    const row = (await desk.list(ada)).get(WORKFLOW);
    assert.match(row!.when!, /18:30/u);
    assert.equal(row!.clockOf, 'Ada');
    assert.ok(row!.next);
    assert.equal(
      (await desk.press(ada, 'setClock', WORKFLOW, FORM, key)).parts,
      'done already',
    );
    assert.match(await written(ada), /schedules_one_clock/u, 'one clock');
  });

  await t.test(
    'whose workflow it is may set it, and it is theirs then',
    async () => {
      assert.match(
        (
          await desk.press(ada, 'giveWorkflow', WORKFLOW, {
            person: hand.principalId,
          })
        ).said,
        /Choose a person/u,
        'who cannot open a workflow gets none',
      );
      assert.match(
        (
          await desk.press(ada, 'giveWorkflow', WORKFLOW, {
            person: bea.principalId,
          })
        ).said,
        /Bea looks after/u,
      );
      assert.equal(
        (await desk.list(bea)).get(WORKFLOW)!.clockOf,
        'Ada',
        'still hers',
      );
      const set = await desk.press(bea, 'setClock', WORKFLOW, {
        ...FORM,
        at: '06:00',
      });
      assert.match(set.parts, /The clock of Ada ends/u);
      const row = (await desk.list(ada)).get(WORKFLOW)!;
      assert.deepEqual([row.clockOf, row.owner], ['Bea', 'Bea']);
    },
  );

  await t.test('who is away: another pauses it and ends it', async () => {
    assert.match(
      (await desk.press(ada, 'holdClock', WORKFLOW, { what: 'pause' })).said,
      /starts nothing until/u,
    );
    assert.match((await desk.list(bea)).get(WORKFLOW)!.when!, /paused/u);
    assert.equal(
      (await desk.press(ada, 'holdClock', WORKFLOW, { what: 'goOn' })).said,
      'notYours',
    );
    assert.match(
      (await desk.press(bea, 'holdClock', WORKFLOW, { what: 'goOn' })).said,
      /starts again/u,
    );
    assert.match(
      (await desk.press(ada, 'holdClock', WORKFLOW, { what: 'end' })).said,
      /nothing any more/u,
    );
    assert.equal(
      (await desk.list(bea)).get(WORKFLOW)!.when,
      'No clock is set.',
    );
  });

  await t.test('“Start now”: once for each press', async () => {
    const key = randomUUID();
    for (let press = 0; press < 2; press += 1)
      assert.match(
        (await desk.press(bea, 'startNow', WORKFLOW, {}, key)).said,
        /starts within a minute/u,
      );
    assert.equal(
      (await desk.press(hand, 'startNow', WORKFLOW)).said,
      'no button',
    );
    await desk.pressed(key);
    await Promise.all([desk.look(), desk.look()]);
    await desk.look();
    await desk.work();
    assert.deepEqual(
      (await desk.clockRuns(key)).map(({ status }) => status),
      ['COMPLETED'],
    );
    assert.equal((await desk.clock(key)).state, 'ended');
    const row = (await desk.list(bea)).get(WORKFLOW)!;
    assert.match(row.last!, /: 1 started\./u);
    assert.equal(row.when, 'No clock is set.');
  });

  await t.test('each stays in its company', async () => {
    const there = await desk.secondCompany();
    const far = await desk.somebody(
      'Far',
      { may: [], opens: true, company: there },
      { company: there },
    );
    await desk.set(ada, WORKFLOW);
    // Not even who approves changes, for whom the company is another one.
    await desk.approves(far);
    assert.equal((await desk.list(far)).size, 0);
    assert.equal(await written(far), 'schedule.unavailable');
    assert.equal(
      (await desk.press(far, 'holdClock', WORKFLOW, { what: 'end' })).said,
      'no button',
    );
    assert.equal(
      (await desk.list(ada, there)).get(WORKFLOW)?.when,
      'No clock is set.',
      'the clock of one company is none of the other',
    );
  });
}
