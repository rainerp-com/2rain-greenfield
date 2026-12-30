/**
 * CONFIG-2: a change that nobody approved yet, and what the cure makes of it.
 * As it was asked for, the application refuses four things its own forms let
 * pass; written better, each of them goes. Two companies on PostgreSQL.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  cureAll,
  designOf,
  type Change,
  type Trial,
} from '../../packages/customization/src/config-cure.js';
import {
  hireBase,
  hireRelease,
  type Row,
} from '../helpers/company-rule-fixture.js';
import { compiles } from '../helpers/config-cure-run.js';
import { presses } from '../helpers/config-cure-press.js';
import {
  check,
  code,
  entity,
  field,
  link,
  operation,
  own,
  relation,
  stages,
  type,
  V,
  waits,
  wickPrice,
} from '../helpers/config-made-up.js';
import { ConfigDriver, withConfigWorld } from '../helpers/config-world.js';

const trial: Trial = {
  live: hireBase(),
  pending: [
    type('Boat'),
    stages(
      'boat',
      ['Moored', 'At sea', 'Cast off'],
      ['At sea', 'Moored', 'Moor'],
    ),
    type('Trip', [
      { label: 'Reason', type: 'text' },
      { label: 'Crew', type: 'number' },
    ]),
    link('trip', 'Boat', 'boat'),
    stages('trip', ['Planned', 'Out', 'Leave'], ['Planned', 'Dropped', 'Drop']),
    {
      kind: 'addLinkedStep',
      entity: entity('trip'),
      action: 'Leave',
      link: relation('trip_boat'),
      operation: operation('boat_action_cast_off'),
    },
    waits('trip', 'Drop', { kind: 'textGiven', field: field('trip_reason') }),
    type('Watch', [{ label: 'Crew', type: 'number' }]),
    stages(
      'watch',
      ['Standing', 'Stood', 'Stand down'],
      ['Standing', 'Called off', 'Call off'],
    ),
    check(
      'watch',
      'has_crew',
      { ...V, kind: 'required', operand: own('watch_crew') },
      ['action_stand_down'],
    ),
    type('Wick', [
      { label: 'Hours', type: 'number' },
      { label: 'Length', type: 'number' },
    ]),
    code(wickPrice()),
  ] as readonly Change[],
};

test(
  'as it was asked for, four things are refused',
  { timeout: 300_000 },
  async (t) => {
    const design = designOf(trial) as Row;
    await withConfigWorld(
      'cure-asked',
      design,
      hireRelease(design),
      async (at) => {
        const { make, press } = presses(
          at,
          new ConfigDriver(at, design, checkConfig(design)),
        );
        const trip = await make('trip');
        const watch = await make('watch');
        assert.deepEqual([trip.said, watch.said], ['succeeded', 'succeeded']);
        for (const said of [
          await press('trip', 'trip_action_leave', trip.recordId, {
            reviewed: true,
          }),
          await press('trip', 'trip_action_drop', trip.recordId),
          await press('watch', 'watch_action_stand_down', watch.recordId),
          (await make('wick')).said,
        ]) {
          t.diagnostic(said.slice(0, 200));
          assert.notEqual(said, 'succeeded');
        }
      },
    );
  },
);

test('with its cure each of them goes', { timeout: 300_000 }, async (t) => {
  let at = trial;
  let cured = cureAll(at, { compiles });
  // Two questions of this change: the owner takes the first choice of each.
  const asked: string[] = [];
  for (;;) {
    for (const { sort, cures, finding } of cured.answers)
      t.diagnostic(`${sort}: ${finding.subject}: ${cures[0]?.says ?? 'none'}`);
    const question = cured.answers.find(({ sort }) => sort !== 'alone');
    at = cured.trial;
    if (!question) break;
    asked.push(`${question.sort} ${question.finding.subject}`);
    const [first] = question.cures;
    at = { ...at, pending: [...first!.pending, ...first!.more] };
    cured = cureAll(at, { compiles });
  }
  assert.deepEqual(asked.sort(), [
    `choice ${operation('trip_action_leave')}`,
    `choice ${operation('watch_action_stand_down')}`,
  ]);
  const { design } = cured;
  const report = checkConfig(design);
  assert.deepEqual(
    report.findings.filter(({ answer }) => answer === 'doesNotHold'),
    [],
  );
  await withConfigWorld(
    'cure-cured',
    design as Row,
    hireRelease(design as Row),
    async (at) => {
      const { make, press } = presses(
        at,
        new ConfigDriver(at, design as Row, report),
      );
      const boat = await make('boat');
      // The box now says that it is a must, and the form holds to it.
      const without = await make('trip');
      t.diagnostic(without.said.slice(0, 200));
      assert.notEqual(without.said, 'succeeded');
      const trip = await make('trip', {}, { boat: boat.recordId });
      const other = await make(
        'trip',
        {},
        { boat: (await make('boat')).recordId },
      );
      const watch = await make('watch', { crew: '4' });
      assert.deepEqual(
        [
          trip.said,
          await press('trip', 'trip_action_leave', trip.recordId, {
            reviewed: true,
          }),
          await press('trip', 'trip_action_drop', other.recordId, {
            says: { reason: 'Fog' },
          }),
          await press('watch', 'watch_action_stand_down', watch.recordId),
          (await make('wick', { hours: '3' })).said,
        ],
        ['succeeded', 'succeeded', 'succeeded', 'succeeded', 'succeeded'],
      );
      // Without the value it still says what is missing.
      const third = await make(
        'trip',
        {},
        { boat: (await make('boat')).recordId },
      );
      const silent = await press('trip', 'trip_action_drop', third.recordId);
      t.diagnostic(silent.slice(0, 200));
      assert.match(silent, /“Reason” on A name is empty/u);
    },
  );
});
