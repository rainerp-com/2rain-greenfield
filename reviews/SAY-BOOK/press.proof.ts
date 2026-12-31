/** READ-SAY-BOOK: the designs, and what I found unstated in the engine, pressed
 * on PostgreSQL at the gateway. Every press names what the engine has to answer;
 * whether that is stated of the act is printed beside it. From the root:
 * `node --import tsx --test --test-name-pattern='^W1' reviews/SAY-BOOK/press.proof.ts`. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { BUSINESS_ZONE } from '../../packages/canonical-model/src/config-blocks-booking.js';
import { hireRelease } from '../../test/helpers/company-rule-fixture.js';
import {
  bookingDesign,
  conditionless,
  fullWatch,
  type Change,
} from '../../test/helpers/config-booking.js';
import {
  fromNow,
  hours,
  hoursUntil,
  watchesOf,
  type Values,
} from '../../test/helpers/config-booking-world.js';
import { clockedOf } from '../../test/helpers/config-clock-world.js';
import { entity, id, operation } from '../../test/helpers/config-made-up.js';
import {
  ConfigDriver,
  withConfigWorld,
  type Run,
} from '../../test/helpers/config-world.js';
import { DESIGNS } from './designs.js';

const COUNTER = 'somebody with the role “Counter”';
interface Desk {
  readonly book: ReturnType<typeof watchesOf>;
  readonly clock: ReturnType<typeof clockedOf>;
  readonly people: ReadonlyMap<string, Run>;
  readonly says: (words: string) => void;
  /** When it was booked from, on the clock of the business. */
  readonly startOf: (owner: string) => Promise<string>;
  /** The clocks of the owner in the bar of every page, and its own button. */
  readonly bar: (stop: boolean) => Promise<string>;
  /** `code` null: it has to go. */
  readonly does: (
    what: string,
    type: string,
    act: string,
    recordId: string,
    given: Values | undefined,
    code: string | null,
    who?: Run,
  ) => Promise<void>;
}
const at = (
  name: string,
  design: () => ReturnType<typeof bookingDesign>,
  work: (desk: Desk) => Promise<void>,
) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const made = design();
    const { acts } = together(made);
    const no: string[] = [];
    await withConfigWorld(
      `read-book-${name.toLowerCase()}`,
      made,
      hireRelease(made),
      async (world) => {
        const driver = new ConfigDriver(world, made, checkConfig(made), true);
        const book = watchesOf(world, driver);
        const clock = clockedOf(world, driver);
        await work({
          ...{ book, clock, people: world.people },
          says: (words) => t.diagnostic(words),
          startOf: async (owner) =>
            (
              await world.pool.query<{ at: string }>(
                `SELECT to_char(lower(f.agreed_interval) AT TIME ZONE (f.calendar->>'zone'),'YYYY-MM-DD"T"HH24:MI:SS.US') AS at
                   FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (owner_key)
                  WHERE o.record_id = $1 AND f.state = 'inUse'`,
                [owner],
              )
            ).rows[0]!.at,
          bar: (stop) =>
            world.people.get('the owner')!(async (view) => {
              const { timeClock } = world.runtime as unknown as {
                timeClock: {
                  myOpenEntries: (view: unknown) => Promise<{
                    entries: { entryId: string; revision: number }[];
                  }>;
                  ownClockOut: (view: unknown, one: unknown) => Promise<object>;
                };
              };
              const { entries } = await timeClock.myOpenEntries(view);
              const [one] = entries;
              const said =
                stop && one
                  ? await timeClock.ownClockOut(view, {
                      entryId: one.entryId,
                      entryRevision: one.revision,
                    })
                  : null;
              return `${String(entries.length)} shown${said ? `, stopped: ${JSON.stringify(said)}` : ''}`;
            }),
          does: async (what, type, act, recordId, given, code, who) => {
            const isClock = /clock_(in|out)$/u.test(act);
            const said = isClock
              ? await clock.press(type, act, recordId, given, who)
              : await book.press(type, act, recordId, given, who);
            const needs = acts.get(operation(`${type}_${act}`))?.needs ?? [];
            const stated =
              code === null
                ? ''
                : needs.some(({ refusal }) => refusal === code)
                  ? ' [stated]'
                  : ' [STATED BY NOBODY]';
            t.diagnostic(
              `${type} ${act}, ${what}: ${said.slice(0, 230)}${stated}`,
            );
            if (code === null ? said !== 'succeeded' : !said.includes(code))
              no.push(`${type} ${act}, ${what}: ${said}`);
          },
        });
      },
    );
    assert.deepEqual(no, []);
  });
/** One is held, confirmed, and handed over where that is asked. */
const lend = async (
  { book, does }: Desk,
  type: string,
  role: string,
  owner: string,
  thing: string,
  interval: Values,
  acts: readonly string[] = ['confirm', 'start'],
  who?: Run,
) => {
  await does(
    'all there',
    type,
    `${role}_hold`,
    owner,
    { resourceId: thing, quantity: '1', interval },
    null,
    who,
  );
  for (const act of acts)
    await does(
      'all there',
      type,
      `${role}_${act}`,
      owner,
      await book.pin(owner, type, role),
      null,
      who,
    );
};

/** Every way that the check gives for a type, pressed step by step. */
const allWays = async (
  { book, says }: Desk,
  design: string,
  type: string,
  thing: () => Promise<string>,
) => {
  const { types, ways } = checkConfig(conditionless(DESIGNS[design]!()), {
    companies: [{ name: 'north', setUp: [BUSINESS_ZONE.id] }],
  });
  says(`${type}: ${String(types.get(entity(type)))}`);
  for (const [n, way] of (ways.get(entity(type)) ?? []).entries())
    says(`way ${String(n + 1)}: ${(await book.walk(way, thing)) ?? 'went'}`);
};

at('R1', DESIGNS.R1!, async (desk) => {
  const { book, does, people, startOf } = desk;
  await allWays(desk, 'R1', 'hire', () => book.make('bike'));
  const [bike, other] = [await book.make('bike'), await book.make('bike')];
  const [first, second, third] = [
    await book.make('hire'),
    await book.make('hire'),
    await book.make('hire'),
  ];
  const counter = people.get(COUNTER)!;
  await lend(desk, 'hire', 'bike', third, bike, hours(6), ['confirm']);
  await lend(desk, 'hire', 'bike', first, bike, fromNow(1), undefined, counter);
  await does(
    'before its hour',
    'hire',
    'bike_start',
    third,
    await book.pin(third, 'hire', 'bike'),
    'booking.invalidStart',
  );
  // Its hours are over, and it is still out.
  await book.later(hoursUntil(2));
  await does(
    'it is late, and wanted for a later day',
    'hire',
    'bike_hold',
    second,
    { resourceId: bike, quantity: '1', interval: hours(5) },
    'booking.capacityTaken',
  );
  await does(
    'it is late, and booked for another day',
    'hire',
    'bike_change_interval',
    third,
    { ...(await book.pin(third, 'hire', 'bike')), interval: hours(7) },
    'booking.capacityTaken',
  );
  await does(
    'its own hours are over, and it stays longer',
    'hire',
    'bike_change_interval',
    first,
    {
      ...(await book.pin(first, 'hire', 'bike')),
      interval: {
        ...hours(4),
        start: await startOf(first),
      },
    },
    null,
  );
  await does(
    'another bike',
    'hire',
    'bike_hold',
    second,
    { resourceId: other, quantity: '1', interval: hours(5) },
    null,
  );
  await does(
    'all there',
    'hire',
    'bike_return',
    first,
    await book.pin(first, 'hire', 'bike'),
    null,
    counter,
  );
});
at('R2', DESIGNS.R2!, async (desk) => {
  const { book, does } = desk;
  const [tool, rental] = [await book.make('tool'), await book.make('rental')];
  await lend(desk, 'rental', 'tool', rental, tool, fromNow(1), ['confirm']);
  await does('all there', 'rental', 'action_agree', rental, undefined, null);
  await does(
    'all there',
    'rental',
    'tool_start',
    rental,
    await book.pin(rental, 'rental', 'tool'),
    null,
  );
  await does(
    'the tool is still out',
    'rental',
    'action_finish',
    rental,
    undefined,
    'MODULE_MOVE_BOOKINGS_OPEN',
  );
  await does(
    'all there',
    'rental',
    'tool_return',
    rental,
    await book.pin(rental, 'rental', 'tool'),
    null,
  );
  await does('all there', 'rental', 'action_finish', rental, undefined, null);
});

at('W1', DESIGNS.W1!, async ({ book, does, says }) => {
  const { types, ways } = checkConfig(conditionless(DESIGNS.W1!()), {
    companies: [{ name: 'north', setUp: [BUSINESS_ZONE.id] }],
  });
  says(
    `the check: ${String(types.get(entity('hire')))}; its ways: ${(
      ways.get(entity('hire')) ?? []
    )
      .map((way) => way.map(({ act }) => act.label).join(', '))
      .join(' | ')}`,
  );
  const option = (type: string, one: string) =>
    id(`option.custom_${type}_size_${one}`);
  for (const mine of ['small', 'large'])
    for (const theirs of ['small', 'large'])
      await does(
        `hire ${mine}, bike ${theirs}`,
        'hire',
        'bike_hold',
        await book.make('hire', { size: option('hire', mine) }),
        {
          resourceId: await book.make('bike', {
            size: option('bike', theirs),
          }),
          ...{ quantity: '1', interval: hours(5) },
        },
        'booking.resourceIneligible',
      );
});

at('W2', DESIGNS.W2!, async ({ book, clock, does }) => {
  await clock.link();
  await does(
    'as it is brought',
    'repair',
    'clock_in',
    await book.make('repair'),
    undefined,
    'timeClock.stageNotAllowed',
  );
});

at('E1', DESIGNS.E1!, async (desk) => {
  const { book, clock, does, says } = desk;
  await clock.link();
  const [repair, next] = [await book.make('repair'), await book.make('repair')];
  await does('all there', 'repair', 'clock_in', repair, undefined, null);
  await does(
    'somebody is clocked in',
    'repair',
    'action_finish',
    repair,
    undefined,
    'MODULE_RECORD_STILL_HAS',
  );
  await does(
    'all there',
    'repair',
    'clock_out',
    repair,
    await clock.mine(repair),
    null,
  );
  await does('all there', 'repair', 'action_finish', repair, undefined, null);
  // Put away while its clock runs.
  const third = await book.make('repair');
  await does('all there', 'repair', 'clock_in', third, undefined, null);
  says(`archive while the clock runs: ${await clock.putAway('repair', third)}`);
  await does(
    'the clock runs on one that is put away',
    'repair',
    'clock_in',
    next,
    undefined,
    'timeClock.alreadyClockedIn',
  );
  says(`in the bar of every page: ${await desk.bar(true)}`);

  const party = await book.make('party');
  const line = await book.make(
    'party_lines',
    { line_number: '1', place: 'The lawn' },
    { parent: party },
  );
  const tent = await book.make('tent');
  await lend(desk, 'party_lines', 'tent', line, tent, fromNow(1));
  await does(
    'a line has a tent',
    'party',
    'action_end',
    party,
    undefined,
    'MODULE_MOVE_BOOKINGS_OPEN',
  );
  await does(
    'a line has a tent',
    'party',
    'archive',
    party,
    undefined,
    'MODULE_ARCHIVE',
  );
  await does(
    'all there',
    'party_lines',
    'tent_return',
    line,
    await book.pin(line, 'party_lines', 'tent'),
    null,
  );
  await does('all there', 'party', 'action_end', party, undefined, null);
  // One that is only confirmed: does it keep the party from its end?
  const [second, held] = [await book.make('party'), await book.make('tent')];
  const other = await book.make(
    'party_lines',
    { line_number: '1', place: 'The lawn' },
    { parent: second },
  );
  await lend(desk, 'party_lines', 'tent', other, held, hours(5), ['confirm']);
  says(
    `End while a tent is confirmed, and not out: ${await book.press('party', 'action_end', second)}`,
  );
});

at(
  'Full',
  () => bookingDesign(fullWatch() as readonly Change[]),
  async (desk) => {
    const { book, does } = desk;
    const make = await book.make('make');
    const [lamp, late] = [
      await book.make('lamp', {}, { make }),
      await book.make('lamp', {}, { make }),
    ];
    const [one, two, three] = [
      await book.make('watch'),
      await book.make('watch'),
      await book.make('watch'),
    ];
    const watch = 'watch';
    await lend(desk, watch, 'lamp', one, late, fromNow(1));
    await lend(desk, watch, 'lamp', two, lamp, hours(2), ['confirm']);
    await lend(desk, watch, 'lamp', three, lamp, hours(5), ['confirm']);
    await book.later(hoursUntil(2, '10:30'));
    await does(
      'for one that is late with somebody else',
      watch,
      'lamp_exchange',
      two,
      {
        ...(await book.pin(two, watch, 'lamp')),
        ...{ replacementResourceId: late, reason: 'It is broken' },
      },
      'booking.capacityTaken',
    );
    await book.later(hoursUntil(3));
    await does(
      'late, with a new end when somebody else has it',
      watch,
      'lamp_start',
      two,
      {
        ...(await book.pin(two, watch, 'lamp')),
        interval: { ...hours(2), end: hours(6).end },
      },
      'booking.newEndTaken',
    );
  },
);
