/**
 * SAY-BOOK: what the booking engine states, in the check: a booking that has
 * everything, and one planted fault for each kind, told by its right name. The
 * types are made up; no code names one. They are pressed in
 * `config-booking.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { BUSINESS_ZONE } from '../../packages/canonical-model/src/config-blocks-booking.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  beaconVoyage,
  bookingDesign,
  books,
  conditionless,
  datedWatch,
  fullWatch,
  lampWatch,
  linedRound,
} from '../helpers/config-booking.js';
import { entity, operation, role, type } from '../helpers/config-made-up.js';

const ALL: CheckInput = {
  companies: [{ name: 'north', setUp: [BUSINESS_ZONE.id] }],
};
const lamp = bookingDesign(lampWatch());
const beacon = bookingDesign(beaconVoyage());
const HOLD = operation('watch_lamp_hold');
const VOYAGE = operation('voyage_beacon_hold');
/** What is told of an act, shortly. */
const told = (design: Row, subject: string, input: CheckInput = ALL) =>
  checkConfig(design, input)
    .findings.filter((one) => one.subject === subject)
    .map(({ answer, question, story }) => [answer, question, story] as const);
/** What whoever is refused can fill in there and then is told as a hint. */
const hinted = (design: Row, subject: string) =>
  checkConfig(design, ALL)
    .hints.filter((one) => one.subject === subject && one.kind === 'fillIn')
    .map(({ story }) => story)
    .join('\n');
const changed = (work: (design: Row) => void, from = lamp): Row => {
  const design = structuredClone(from);
  work(design);
  return design;
};
const buttonOf = (design: Row, operationId: string): Row =>
  (design.surfaces as Row[])
    .flatMap(
      ({ composition }) => ((composition as Row)?.actions ?? []) as Row[],
    )
    .find((one) =>
      (one.steps as Row[]).some(
        (step) => (step.operation as Row).targetId === operationId,
      ),
    )!;

test('Hold: nothing is found where all is there', () => {
  assert.deepEqual(told(lamp, HOLD), []);
  assert.deepEqual(told(beacon, VOYAGE), []);
});
test('Hold: a time zone of which nobody has said is “not known”, and one that is missing a fault', () => {
  const [open] = told(lamp, HOLD, {});
  assert.equal(open?.[0], 'notKnown');
  assert.match(open?.[2] ?? '', /time zone of the whole business/u);
  const [none] = told(lamp, HOLD, {
    companies: [{ name: 'north', setUp: ['businessCalendar'] }],
  });
  assert.deepEqual(none?.slice(0, 2), ['doesNotHold', 'where']);
});
test('Hold, a planted fault: the button does not ask which one', () => {
  const design = changed((one) => {
    const button = buttonOf(one, HOLD) as { steps: Row[] };
    button.steps[0]!.bindings = (button.steps[0]!.bindings as Row[]).filter(
      ({ path }) => (path as string[])[1] !== 'resourceId',
    );
  });
  const [only, ...more] = told(design, HOLD);
  assert.deepEqual(
    [only?.[0], only?.[1], more.length],
    ['doesNotHold', 'where', 0],
  );
  assert.match(only?.[2] ?? '', /a Lamp has to be chosen/u);
});
test('Hold, a planted fault: the box for the hours does not say that it is a must', () => {
  const design = changed((one) => {
    const button = buttonOf(one, HOLD) as { inputs: Row[] };
    button.inputs = button.inputs.map((input) => ({
      ...input,
      ...(input.type === 'interval' ? { required: false } : {}),
    }));
  });
  assert.match(hinted(design, HOLD), /the hours have to be given/u);
  assert.equal(hinted(lamp, HOLD), '');
});
test('Hold, a planted fault: nobody who works there may see what is booked', () => {
  const design = bookingDesign([
    ...lampWatch(),
    role('blind', 'Blind keeper', [
      'watch_read',
      'watch_create',
      'watch_update',
      'watch_bookings',
    ]),
    role('keeper', 'Keeper', [
      'watch_read',
      'watch_create',
      'watch_update',
      'watch_bookings',
      'lamp_read',
    ]),
    role('narrow', 'Narrow keeper', [
      'watch_read',
      'watch_create',
      'watch_update',
      'lamp_read',
    ]),
  ]);
  const as = (roleKey: string): CheckInput => ({
    ...ALL,
    people: [{ name: 'Ada', roles: [{ roleKey, companies: 'all' }] }],
  });
  assert.deepEqual(told(design, HOLD, as('keeper')), []);
  for (const one of ['blind', 'narrow'])
    assert.deepEqual(
      told(design, HOLD, as(one))[0]?.slice(0, 2),
      ['doesNotHold', 'who'],
      one,
    );
});
test('Hold, a planted fault: what has to match may stay empty', () => {
  const design = bookingDesign(beaconVoyage({ harbour: false }));
  assert.match(hinted(design, VOYAGE), /“Harbour” has to be filled in/u);
  const [only, ...more] = told(design, VOYAGE);
  assert.deepEqual([only?.[0], more.length], ['notKnown', 0]);
  assert.match(only?.[2] ?? '', /“Harbour” of the Beacon/u);
});
test('Hold: a thing that begins where it is not booked is “not known”', () => {
  const all = told(bookingDesign(beaconVoyage({ first: 'Down' })), VOYAGE);
  assert.deepEqual(
    all.map(([answer]) => answer),
    ['notKnown'],
  );
});

const NAMES = ['confirm', 'cancel', 'change_interval', 'start', 'return'];
test('A booking of a record without stages is followed to its end', () => {
  const { types, ways } = checkConfig(conditionless(lamp), ALL);
  assert.equal(types.get(entity('watch')), 'holds');
  assert.equal(types.get(entity('lamp')), 'holds');
  const [first] = ways.get(entity('watch'))!;
  assert.deepEqual(
    first!.map(({ act }) => act.label),
    ['New Watch', 'Hold Lamp', 'Confirm Lamp', 'Hand over Lamp', 'Return Lamp'],
  );
});
test('One that nobody hands over ends with its hours, and dates without a button ask nobody', () => {
  const design = bookingDesign(
    lampWatch({ fulfilment: 'scheduled' }).slice(0, 3),
  );
  const { types, findings } = checkConfig(conditionless(design), ALL);
  assert.equal(types.get(entity('watch')), 'holds');
  assert.ok(!findings.some(({ subject }) => /watch/u.test(subject)));
});
test('A booking of a record with stages is “not known”, act by act, by its own name', () => {
  for (const does of NAMES.filter((one) => one !== 'change_interval')) {
    const [only, ...more] = told(beacon, operation(`voyage_beacon_${does}`));
    assert.deepEqual([only?.[0], more.length], ['notKnown', 0], does);
    assert.match(
      only?.[2] ?? '',
      /a Beacon has to be .* for it\. Where a booking stands/u,
    );
  }
});
test('Two things for one record are “not known” too', () => {
  const design = bookingDesign([
    ...lampWatch(),
    type('Whistle'),
    books('watch', 'whistle'),
  ]);
  assert.equal(
    checkConfig(conditionless(design), ALL).types.get(entity('watch')),
    'notKnown',
  );
});
test('Confirm, a planted fault: the button does not say which booking', () => {
  for (const does of [
    'confirm',
    'cancel',
    'start',
    'return',
    'change_interval',
  ]) {
    const id = operation(`watch_lamp_${does}`);
    const design = changed((one) => {
      const button = buttonOf(one, id) as { steps: Row[] };
      button.steps[0]!.bindings = (button.steps[0]!.bindings as Row[]).filter(
        ({ path }) => (path as string[])[1] !== 'bookingId',
      );
    });
    const [only, ...more] = told(design, id);
    assert.deepEqual(
      [only?.[0], only?.[1], more.length],
      ['doesNotHold', 'where', 0],
      does,
    );
  }
});
test('Confirm, a planted fault: the stage in which it may be done is there no more', () => {
  const id = operation('voyage_beacon_confirm');
  const design = changed((one) => {
    const op = (one.operations as Row[]).find((op) => op.operationId === id)!;
    Object.assign(op, {
      precondition: JSON.parse(
        JSON.stringify(op.precondition).replaceAll('voyage_agreed', 'gone'),
      ) as Row,
    });
  }, beacon);
  assert.ok(
    told(design, id).some(
      ([answer, , story]) =>
        answer === 'doesNotHold' && /a stage in/u.test(story),
    ),
  );
});
test('What is still booked keeps the record from being called off, and from its archive', () => {
  const waits = (design: Row, subject: string) =>
    checkConfig(design, ALL)
      .hints.filter((one) => one.subject === subject)
      .map(({ story }) => story)
      .join('\n');
  assert.match(
    waits(beacon, operation('voyage_action_call_off')),
    /nothing may still be booked/u,
  );
  assert.doesNotMatch(waits(beacon, operation('voyage_action_end')), /booked/u);
  const strict = bookingDesign(beaconVoyage({ release: true }));
  assert.match(
    waits(strict, operation('voyage_action_end')),
    /nothing may still be booked/u,
  );
  for (const one of ['voyage', 'beacon'])
    assert.match(
      waits(beacon, operation(`${one}_archive`)),
      /nothing may be booked for it/u,
    );
});
test('Change dates: that the dates of the record follow is “not known” by its own name', () => {
  const [only, ...more] = told(
    bookingDesign(datedWatch()),
    operation('watch_lamp_change_interval'),
  );
  assert.deepEqual([only?.[0], more.length], ['notKnown', 0]);
  assert.match(only?.[2] ?? '', /the dates of the record are changed with it/u);
});

const full = bookingDesign(fullWatch());
const RECORDED = [
  ...(['exchange', 'down', 'works_again', 'down_undo', 'charge_stop'] as const),
  ...(['charge_go_on', 'collected', 'correct_moment', 'correct'] as const),
];
test('What is recorded of one that is out is followed, each act on a way', () => {
  const { types, ways } = checkConfig(conditionless(full), ALL);
  assert.equal(types.get(entity('watch')), 'holds');
  const done = new Set(
    ways
      .get(entity('watch'))!
      .flat()
      .map(({ act }) => act.actId),
  );
  for (const does of RECORDED) {
    assert.deepEqual(told(full, operation(`watch_lamp_${does}`)), [], does);
    assert.ok(done.has(operation(`watch_lamp_${does}`)), does);
  }
});
test('A planted fault: one of the buttons of an act leaves out what it needs', () => {
  const leavesOut = (does: string, argument: string) =>
    changed((one) => {
      const button = buttonOf(one, operation(`watch_lamp_${does}`)) as {
        steps: Row[];
      };
      button.steps[0]!.bindings = (button.steps[0]!.bindings as Row[]).filter(
        ({ path }) => (path as string[])[1] !== argument,
      );
    }, full);
  for (const [does, argument, question] of [
    ['exchange', 'replacementResourceId', 'where'],
    ['exchange', 'reason', 'where'],
    ['down', 'pauseReason', 'where'],
    ['down_undo', 'void', 'where'],
    ['collected', 'pauseReason', 'where'],
    ['correct_moment', 'start', 'what'],
    ['correct', 'evidenceId', 'where'],
    ['correct', 'reason', 'where'],
    ['correct', 'start', 'what'],
  ] as const) {
    const [only, ...more] = told(
      leavesOut(does, argument),
      operation(`watch_lamp_${does}`),
    );
    assert.deepEqual(
      [only?.[0], only?.[1], more.length],
      ['doesNotHold', question, 0],
      `${does} ${argument}`,
    );
  }
});
test('What is not stated is “not known” by its own name', () => {
  for (const [key, value] of [
    ['stock', { operationId: 'northstar.app:operation.custom_out' }],
    ['asks', { record: { entityId: entity('lamp') } }],
    ['overbook', true],
    ['records', 'losses'],
    ['kind', 'pool'],
    ['kind', 'class'],
    ['operation', 'noShow'],
  ] as const) {
    const design = changed((one) => {
      const swap = (one.operations as Row[]).find(
        ({ operationId }) => operationId === operation('watch_lamp_exchange'),
      )!;
      Object.assign(swap.booking as Row, { [key]: value });
    }, full);
    const { types, findings } = checkConfig(conditionless(design), ALL);
    assert.equal(types.get(entity('watch')), 'notKnown', key);
    assert.ok(
      findings.some(({ subject }) =>
        subject.startsWith(`operations.booking.${key}`),
      ),
      `${key} ${String(value)}`,
    );
  }
});

test('What every company shares is “not known” for whoever is no owner', () => {
  const design = structuredClone(
    bookingDesign([...lampWatch(), role('keeper', 'Keeper', ['watch_read'])]),
  );
  for (const one of design.entities as Row[])
    if (one.entityId === entity('lamp')) one.companyOwnership = 'tenantShared';
  const all = told(design, HOLD);
  assert.ok(all.every(([answer]) => answer === 'notKnown'));
  assert.match(all.map(([, , story]) => story).join(), /every company shares/u);
});
test('A thing on lines, two at once, and one that is checked for a while', () => {
  const design = bookingDesign(linedRound());
  for (const one of ['horn', 'flag'])
    assert.deepEqual(
      told(design, operation(`round_lines_${one}_hold`)),
      [],
      one,
    );
  const { hints } = checkConfig(design, ALL);
  const words = hints
    .filter(({ subject }) => subject === operation('round_lines_horn_hold'))
    .map(({ story }) => story)
    .join('\n');
  assert.match(words, /its hours may not begin at once/u);
  assert.match(
    words,
    /no more may have the Horn in those hours than “Places” says/u,
  );
  assert.ok(
    hints.some(
      ({ subject, story }) =>
        subject === operation('round_action_call_off') &&
        /nothing may still be booked/u.test(story),
    ),
  );
});
