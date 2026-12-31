/**
 * SAY-BOOK-CURE: no guard of a booking or of a clock is left out. For every act
 * that is stated: each trigger on the tables it writes, and each refusal of the
 * functions it runs, raised or handed back, is stated, explained, or “not known”
 * by its own name. It reads the database as it stands, so a new guard, or a new
 * refusal in an old one, is red here until somebody states it. What stands in
 * TypeScript alone is held against a list that was made by hand.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { rows } from '../../packages/canonical-model/src/record-fact.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  BOOKED,
  BY_HAND,
  CLOCKS,
  LOOKS,
} from '../helpers/config-booking-guards.js';
import { readerDesign } from '../helpers/config-booking-reader.js';
import {
  bookingDesign,
  conditionless,
  datedWatch,
  errands,
  ratedShifts,
  shifts,
  wholeWatch,
} from '../helpers/config-booking.js';
import {
  gapsOf,
  reachFrom,
  theDatabase,
  type Look,
  type Said,
  type Snapshot,
} from '../helpers/config-guards.js';
import { operation } from '../helpers/config-made-up.js';

const db = theDatabase();
const whole = bookingDesign(wholeWatch());
const said = (...all: readonly (readonly [Row, string])[]): Said => ({
  stated: JSON.stringify(
    all.map(([design, id]) => {
      const { needs, inside } = together(design).acts.get(operation(id))!;
      return [needs, inside];
    }),
  ),
  open: new Map(),
});
/** Each act, its line in the list, and what the check says of it. */
const ACTS: ReadonlyMap<string, readonly [Look, Said]> = new Map([
  ...Object.entries(LOOKS).map(
    ([name, look]) =>
      [name, [look, said([whole, `watch_lamp_${name}`])]] as const,
  ),
  ...Object.entries(CLOCKS).map(([name, look]) => {
    const [errand, chosen] = [
      bookingDesign(errands()),
      bookingDesign(errands(true)),
    ];
    return [
      name,
      [
        look,
        name === 'set_rate'
          ? said([bookingDesign(ratedShifts()), 'shift_set_rate'])
          : name === 'clock_in'
            ? said(
                [errand, 'errand_clock_in'],
                [errand, 'errand_lines_clock_in'],
                [chosen, 'errand_lines_clock_in'],
              )
            : said([bookingDesign(shifts()), `shift_${name}`]),
      ],
    ] as const;
  }),
]);
const gaps = (name: string, from: Snapshot = db, words?: string) => {
  const [look, { stated, open }] = ACTS.get(name)!;
  return gapsOf(from, look, { stated: words ?? stated, open }, BOOKED);
};

test('every act of a booking and of a clock that is stated stands in the list', () => {
  const ids = (design: Row, key: string, prefix: string) =>
    rows(design, 'operations')
      .filter((op) => op[key] !== undefined)
      .map(({ operationId }) => String(operationId).split(prefix)[1])
      .sort();
  assert.deepEqual(
    ids(whole, 'booking', 'watch_lamp_'),
    Object.keys(LOOKS).sort(),
  );
  assert.deepEqual(
    [
      ...new Set([
        ...ids(bookingDesign(shifts()), 'timeClock', 'custom_shift_'),
        ...ids(bookingDesign(ratedShifts()), 'timeClock', 'custom_shift_'),
      ]),
    ].sort(),
    Object.keys(CLOCKS).sort(),
  );
});

test('each refusal of every act is stated, explained, or not known by its name', () => {
  for (const name of ACTS.keys()) assert.deepEqual(gaps(name), [], name);
});

test('the list says nothing that is not so any more', () => {
  for (const [name, [look, { stated }]] of ACTS) {
    const all = reachFrom(db, look.runs);
    const { codes } = reachFrom(db, look.runs, look.never);
    for (const [one] of Object.entries(look.never ?? {}))
      assert.ok(all.runs.has(one), `${name} does not pass ${one}`);
    for (const code of [
      ...Object.keys(look.not ?? {}),
      ...Object.values(look.unknown ?? {}).flatMap((one) => one.split(/\s+/u)),
    ]) {
      assert.ok(codes.has(code), `${name} does not meet ${code}`);
      // One of the two would be wrong.
      assert.ok(!stated.includes(`"${code}"`), `${name} states ${code}`);
    }
  }
  const [met, guards] = [new Set<string>(), new Set<string>()];
  for (const [look] of ACTS.values()) {
    const { codes, guards: on } = reachFrom(db, look.runs, look.never);
    for (const code of codes.keys()) met.add(code);
    for (const guard of on.values()) guards.add(guard);
  }
  const unused = (list: object, seen: ReadonlySet<string>) =>
    Object.keys(list).filter((one) => !seen.has(one));
  assert.deepEqual(unused(BOOKED.nobody, met), []);
  assert.deepEqual(unused(BOOKED.guards, guards), []);
});

test('red: a new guard on one of these tables, and a new refusal in an old one, raised or handed back', () => {
  for (const [relation, name, event] of [
    ['booking_commitments', 'hold', 'INSERT'],
    ['booking_commitments', 'change_interval', 'UPDATE'],
    ['booking_use_revisions', 'down', 'INSERT'],
    ['booking_history', 'return', 'INSERT'],
    ['time_entry_revisions', 'clock_out', 'INSERT'],
    ['labour_rate_lines', 'set_rate', 'INSERT'],
  ] as const) {
    const more = {
      triggers: [
        ...db.triggers,
        {
          ...{ schema: 'platform', relation, name: 'lamp_guard' },
          definition: `CREATE TRIGGER lamp_guard BEFORE ${event} ON platform.${relation} FOR EACH ROW EXECUTE FUNCTION north_star_internal.lamp_guard()`,
        },
      ],
      routines: [
        ...db.routines,
        {
          name: 'lamp_guard',
          definition: `BEGIN RAISE EXCEPTION 'booking.lampLit'; END`,
        },
      ],
    };
    assert.deepEqual(gaps(name, more), [
      `a new guard: ${relation} lamp_guard (lamp_guard)`,
      'booking.lampLit (lamp_guard) is told by nobody',
    ]);
  }
  for (const [name, fn, line] of [
    [
      'exchange',
      'booking_check_remaining',
      `RAISE EXCEPTION 'booking.lampLit'`,
    ],
    [
      'hold',
      'booking_apply',
      `RETURN jsonb_build_object('refused','booking.lampLit')`,
    ],
    ['confirm', 'booking_plan_refusal', `RETURN 'booking.lampLit'`],
    [
      'clock_in',
      'time_apply',
      `RETURN jsonb_build_object('refused',CASE WHEN x THEN 'booking.lampLit' END)`,
    ],
  ] as const)
    assert.deepEqual(
      gaps(name, {
        ...db,
        routines: [
          ...db.routines,
          { name: fn, definition: `BEGIN ${line}; END` },
        ],
      }),
      [`booking.lampLit (${fn}) is told by nobody`],
    );
});

test('red: a statement that is taken out again', () => {
  for (const [name, code] of [
    ['hold', 'booking.capacityTaken'],
    ['change_interval', 'booking.capacityTaken'],
    ['exchange', 'booking.capacityTaken'],
    ['start', 'booking.newEndTaken'],
    ['start', 'booking.historicalOverlap'],
    ['collected', 'booking.momentOrder'],
    ['works_again', 'booking.invalidPause'],
    ['correct', 'booking.noLongerAvailable'],
    ['clock_in', 'timeClock.alreadyClockedIn'],
    ['correct_time', 'timeClock.statedTimeTwice'],
  ] as const) {
    const { stated } = ACTS.get(name)![1];
    assert.match(
      gaps(name, db, stated.replaceAll(`"${code}"`, '""')).join('\n'),
      new RegExp(`^${code} `, 'u'),
      name,
    );
  }
});

test('what stands in TypeScript alone is the list that was made by hand', () => {
  const stated = [...ACTS.values()].map(([, one]) => one.stated);
  // An exchange that brings the other one to a stage, and the ends of records.
  for (const [design, ids] of [
    [readerDesign('moved'), ['trip_van_exchange', 'trip_action_end']],
    [readerDesign('ending'), ['repair_action_finish', 'party_action_end']],
  ] as const)
    stated.push(said(...ids.map((id) => [design, id] as const)).stated);
  stated.push(
    said([bookingDesign(datedWatch()), 'watch_lamp_change_interval']).stated,
  );
  for (const [file, list] of Object.entries(BY_HAND)) {
    const found = new Set(
      [
        ...readFileSync(file, 'utf8').matchAll(
          /'((?:booking|timeClock|worker)\.[A-Za-z]+|MODULE_[A-Z_]+)'/gu,
        ),
      ].map(([, code]) => code!),
    );
    assert.deepEqual(Object.keys(list).sort(), [...found].sort(), file);
    for (const [code, why] of Object.entries(list))
      if (why === 'stated')
        assert.ok(
          stated.some((one) => one.includes(`"${code}"`)),
          code,
        );
  }
});

test('each setting that the list calls not known is so in the check, by its own name', () => {
  const swept = (
    design: Row,
    key: 'booking' | 'timeClock',
    act: string,
    more: Row,
  ) => {
    const copy = structuredClone(conditionless(design));
    for (const op of copy.operations as Row[])
      if (op.operationId === operation(act)) {
        if (key in op) Object.assign(op[key] as Row, more);
        else assert.fail(act);
      }
    return checkConfig(copy).findings.map(({ subject }) => subject);
  };
  const shift = bookingDesign(shifts());
  for (const [design, key, act, more, name] of [
    ...(
      [
        [{ stock: { operationId: 'x' } }, 'stock'],
        [{ records: 'losses' }, 'records=losses'],
        [{ kind: 'pool' }, 'kind=pool'],
        [{ kind: 'class' }, 'kind=class'],
        [{ overbook: true }, 'overbook'],
        [{ operation: 'recordOutage' }, 'operation=recordOutage'],
        [{ operation: 'recordExisting' }, 'operation=recordExisting'],
        [{ memberOperations: ['x'] }, 'memberOperations'],
      ] as const
    ).map(
      ([some, name]) =>
        [whole, 'booking', 'watch_lamp_return', some, name] as const,
    ),
    ...(
      [
        [{ asks: { atEnd: [{ fieldId: 'x', kind: 'photo' }] } }, 'asks.atEnd'],
        [{ asks: { breaks: { name: 'Break', pressed: true } } }, 'asks.breaks'],
        [{ asks: { late: { after: '09:00' } } }, 'asks.late'],
        [{ asks: { over: { fieldId: 'x' } } }, 'asks.over'],
        [{ asks: { approve: { every: 'week' } } }, 'asks.approve'],
        [{ startsWithJob: {} }, 'startsWithJob'],
        [{ jobAtEnd: 'ends' }, 'jobAtEnd'],
        [{ named: {} }, 'named'],
      ] as const
    ).map(
      ([some, name]) =>
        [shift, 'timeClock', 'shift_clock_in', some, name] as const,
    ),
  ])
    assert.ok(
      swept(design, key, act, more).includes(`operations.${key}.${name}`),
      name,
    );
});
