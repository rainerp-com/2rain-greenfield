// postgres-suite: postgres-658 (estimate 90 s)
/**
 * BATCH-276, START-UNDO-1 beside RECORD-FOLLOWS-2: two buttons make the same
 * type for one hire, told apart by a choice: a delivery and a collection. The
 * undo of the one leaves what the other made.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { id, type Json } from '../helpers/record-follows-fixture.js';
import { button, op, type, undo } from '../helpers/start-undo-fixture.js';
import { startUndoWorld } from '../helpers/start-undo-world.js';

const option = (name: string) => id('option', `trip_direction_${name}`);
const OUT = op('hire_trip_generate');
const BACK = op('hire_trip_as_custom_trip_direction_back_generate');
const UNDO_OUT = op('hire_undo_hire_trip_generate_generate');
const UNDO_BACK = op(
  'hire_undo_hire_trip_as_custom_trip_direction_back_generate_generate',
);
const trips = (): Json[] => [
  type('Trip', [
    { label: 'Direction', type: 'choice', options: ['Out', 'Back'] },
  ]),
  {
    kind: 'addLink',
    entity: id('entity', 'trip'),
    label: 'Hire',
    target: id('entity', 'hire'),
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: id('entity', 'trip'),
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
  button('Plan delivery trip', 'hire', 'trip'),
  button('Plan collection trip', 'hire', 'trip', {
    mark: {
      field: id('field', 'trip_direction'),
      option: option('back'),
      first: option('out'),
    },
  }),
  undo('hire', 'hire_trip_generate', undefined, 'Undo delivery trip'),
  undo(
    'hire',
    'hire_trip_as_custom_trip_direction_back_generate',
    undefined,
    'Undo collection trip',
  ),
];

test(
  'two buttons of one type: the undo of the one leaves the other',
  { timeout: 600_000 },
  (t) =>
    startUndoWorld(
      async (w) => {
        /** "out planned" for each trip of the hire, sorted. */
        const stands = async (hire: string) =>
          (
            await Promise.all(
              (await w.standing('trip', hire)).map(
                async ({ recordId, stage }) =>
                  `${
                    String(
                      (await w.stored('trip', recordId)).values[
                        id('field', 'trip_direction')
                      ],
                    ).split('direction_')[1]!
                  } ${stage}`,
              ),
            )
          ).sort();
        const planned = async (name: string) => {
          const { recordId } = await w.add('hire', { name });
          await w.button('hire', recordId, OUT);
          await w.button('hire', recordId, BACK);
          assert.deepEqual(await stands(recordId), [
            'back planned',
            'out planned',
          ]);
          return recordId;
        };
        await t.test(
          'the delivery is undone: the collection stays, and the other way round',
          async () => {
            const [one, two] = [await planned('H1'), await planned('H2')];
            const shown = await w.review('hire', one, UNDO_OUT);
            assert.ok(shown?.kind === 'preview', JSON.stringify(shown));
            assert.equal(shown.rows.length, 1, JSON.stringify(shown.rows));
            assert.equal(
              await w.undo('hire', one, UNDO_OUT),
              'Undone: 1 record is called off.',
            );
            assert.deepEqual(await stands(one), [
              'back planned',
              'out called_off',
            ]);
            assert.equal(
              await w.undo('hire', two, UNDO_BACK),
              'Undone: 1 record is called off.',
            );
            assert.deepEqual(await stands(two), [
              'back called_off',
              'out planned',
            ]);
            // Pressed again it is planned again, and only that way.
            await w.button('hire', one, OUT);
            assert.deepEqual(await stands(one), [
              'back planned',
              'out called_off',
              'out planned',
            ]);
          },
        );
        await t.test(
          'the collection has begun: its undo is refused, the delivery’s is not held by it',
          async () => {
            const hire = await planned('H3');
            const trips = await w.standing('trip', hire);
            for (const { recordId } of trips)
              if (
                (await w.stored('trip', recordId)).values[
                  id('field', 'trip_direction')
                ] === option('back')
              )
                await w.move('trip', recordId, 'start');
            assert.match(
              await w.undo('hire', hire, UNDO_BACK),
              /Trip “H3” was moved on since\./u,
            );
            assert.deepEqual(await stands(hire), [
              'back under_way',
              'out planned',
            ]);
            assert.equal(
              await w.undo('hire', hire, UNDO_OUT),
              'Undone: 1 record is called off.',
            );
            assert.deepEqual(await stands(hire), [
              'back under_way',
              'out called_off',
            ]);
          },
        );
      },
      'batch-276-undo-choice',
      trips(),
    ),
);
