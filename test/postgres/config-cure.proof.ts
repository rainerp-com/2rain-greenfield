/**
 * CURE-1 on PostgreSQL, run by hand:
 * `node --import tsx --test test/postgres/config-cure.proof.ts`. Each fix is asked of
 * Customize's own service, goes live, leaves every stored row of the records as it
 * was, lets the same records go on, and is taken back.
 */
import test from 'node:test';

import {
  curedLive,
  type LiveCase,
  type Presses,
} from '../helpers/config-cure-live.js';
import {
  check,
  entity,
  lines,
  link,
  operation,
  own,
  relation,
  stages,
  type,
  V,
  waits,
} from '../helpers/config-made-up.js';

const BOAT = [
  type('Boat'),
  stages(
    'boat',
    ['Moored', 'At sea', 'Cast off'],
    ['At sea', 'Moored', 'Moor'],
  ),
];
/** A trip has lines, so its boxes are shut once it is out. */
const TRIP = [
  ...BOAT,
  type('Trip', [{ label: 'Crew', type: 'number' }]),
  lines('trip', 'Stops', [{ label: 'Stop', type: 'text', required: true }]),
];
const TRIP_STAGES = stages(
  'trip',
  ['Planned', 'Out', 'Leave'],
  ['Out', 'Dropped', 'Drop'],
);
const leavesWithBoat = {
  kind: 'addLinkedStep',
  entity: entity('trip'),
  action: 'Leave',
  link: relation('trip_boat'),
  operation: operation('boat_action_cast_off'),
};
const crew = check(
  'trip',
  'has_crew',
  { ...V, kind: 'required', operand: own('trip_crew') },
  ['action_drop'],
);
/** A trip that went out with nobody in the box, and one that is still planned. */
const withoutCrew = async ({ make, press }: Presses) => {
  const [out, planned] = [await make('trip'), await make('trip')];
  const other = await make('trip', { crew: '3' });
  for (const { recordId } of [out, other])
    await press('trip', 'trip_action_leave', recordId);
  return {
    ids: [out.recordId, planned.recordId, other.recordId],
    before: [() => press('trip', 'trip_action_drop', out.recordId)],
    after: [
      // The same records go on: one that has it, and one that is asked.
      () => press('trip', 'trip_action_drop', other.recordId),
      () =>
        press('trip', 'trip_action_leave', planned.recordId, {
          says: { crew: '2' },
        }),
      () => press('trip', 'trip_action_drop', planned.recordId),
    ],
  };
};
const leavesWithout = async ({ make, press }: Presses) => {
  const { recordId } = await make('trip');
  return press('trip', 'trip_action_leave', recordId);
};

/** A season ends when every watch has stood, and no action makes one stand. */
const SEASON = {
  base: [
    type('Season'),
    stages('season', ['Open', 'Over', 'Close']),
    type('Watch'),
    link('watch', 'Season', 'season'),
    stages('watch', ['Standing', 'Gone', 'Walk off'], ['Stood', 'Gone', 'Go']),
  ],
  patches: [
    waits('season', 'Close', {
      kind: 'linkedHereIn',
      link: relation('watch_season'),
      states: ['Stood'],
    }),
  ],
  fault: /“Close”: every Watch that links to it has to be Stood/u,
  goes: 'with',
} as const;
const closing =
  (
    first: (
      press: Presses['press'],
      watch: string,
    ) => readonly (() => Promise<string>)[],
  ): LiveCase['records'] =>
  async ({ make, press }) => {
    const season = await make('season');
    const watch = await make('watch', {}, { season: season.recordId });
    const close = () => press('season', 'season_action_close', season.recordId);
    return {
      ids: [season.recordId, watch.recordId],
      before: [close],
      after: [...first(press, watch.recordId), close],
    };
  };

const CASES: readonly LiveCase[] = [
  {
    name: 'cure-must',
    base: TRIP,
    patches: [link('trip', 'Boat', 'boat'), TRIP_STAGES, leavesWithBoat],
    fault: /“Leave”: “Boat” has to be filled in/u,
    fix: /“Boat” has to be filled in on every new Trip from now on/u,
    goes: 'with',
    tells: [/a new Trip can be made without “Boat” today, and no longer can/u],
    records: async ({ make, press }) => {
      const boat = await make('boat');
      const [without, with_] = [
        await make('trip'),
        await make('trip', {}, { boat: boat.recordId }),
      ];
      return {
        ids: [boat.recordId, without.recordId, with_.recordId],
        before: [
          () =>
            press('trip', 'trip_action_leave', without.recordId, {
              reviewed: true,
            }),
        ],
        after: [
          () =>
            press('trip', 'trip_action_leave', with_.recordId, {
              reviewed: true,
            }),
        ],
      };
    },
    closes: async ({ make }) => (await make('trip', {}, {}, false)).said,
  },
  {
    name: 'cure-asks',
    base: [...TRIP, TRIP_STAGES],
    patches: [crew],
    fault: /it never passes while “Crew” is empty/u,
    fix: /“Leave” asks for “Crew” itself, and is refused without it/u,
    goes: 'with',
    tells: [/“Leave” on Trip asks for more then: “Crew” has to be filled in/u],
    records: withoutCrew,
    closes: leavesWithout,
  },
  {
    name: 'cure-first',
    base: [...TRIP, TRIP_STAGES],
    patches: [],
    open: crew,
    fault: /it never passes while “Crew” is empty/u,
    fix: /“Leave” asks for “Crew” itself, and is refused without it/u,
    goes: 'first',
    tells: [/“Leave” on Trip asks for more then: “Crew” has to be filled in/u],
    records: async (at) => ({ ...(await withoutCrew(at)), before: [] }),
    closes: leavesWithout,
  },
  {
    ...SEASON,
    name: 'cure-way',
    fix: /^Watch gets the action “Make it Stood”, from Standing/u,
    tells: [/“Make it Stood” on Watch can be done by whoever holds/u],
    records: closing((press, watch) => [
      () => press('watch', 'watch_action_make_it_stood', watch),
    ]),
  },
  {
    ...SEASON,
    name: 'cure-off',
    fix: /^From today “Close” no longer asks for this/u,
    tells: [/“Close” on Season no longer asks for this/u],
    records: closing(() => []),
  },
];
const only = process.env.CURE_CASE;
for (const one of CASES)
  if (!only || one.name === only)
    test(one.name, { timeout: 300_000 }, (t) => curedLive(t, one));
