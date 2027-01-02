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
  together,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { BUSINESS_ZONE } from '../../packages/canonical-model/src/config-blocks-booking.js';
import { LINKED_WORKER } from '../../packages/canonical-model/src/config-blocks-clock.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  beaconVoyage,
  bookingDesign,
  books,
  datedWatch,
  fullWatch,
  lampWatch,
  linedRound,
} from '../helpers/config-booking.js';
import { readerDesign } from '../helpers/config-booking-reader.js';
import {
  entity,
  field,
  operation,
  role,
  type,
} from '../helpers/config-made-up.js';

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
  const { types, ways } = checkConfig(lamp, ALL);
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
  const { types, findings } = checkConfig(design, ALL);
  assert.equal(types.get(entity('watch')), 'holds');
  assert.ok(!findings.some(({ subject }) => /watch/u.test(subject)));
});
test('A booking of a record with stages is followed in both rows, to the end of each', () => {
  for (const does of NAMES)
    assert.deepEqual(told(beacon, operation(`voyage_beacon_${does}`)), []);
  const { types, ways } = checkConfig(beacon, ALL);
  assert.equal(types.get(entity('voyage')), 'holds');
  const back = ways
    .get(entity('voyage'))!
    .map((way) => way.map(({ act }) => act.label))
    .find((way) => way.includes('Return Beacon'));
  // Held only while it is agreed: that stage comes first.
  assert.deepEqual(back!.slice(0, 3), ['New Voyage', 'Agree', 'Hold Beacon']);
});
test('Two things for one record are two rows, and both are followed', () => {
  const design = bookingDesign([
    ...lampWatch(),
    type('Whistle'),
    books('watch', 'whistle'),
  ]);
  const { types, ways } = checkConfig(design, ALL);
  assert.equal(types.get(entity('watch')), 'holds');
  const all = ways
    .get(entity('watch'))!
    .flat()
    .map(({ act }) => act.label);
  for (const one of ['Return Lamp', 'Return Whistle'])
    assert.ok(all.includes(one), one);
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
  // It ends by an ordinary action: only what is out keeps it from that.
  assert.match(
    waits(beacon, operation('voyage_action_end')),
    /no Beacon may still be out for it/u,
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
      one === 'voyage'
        ? /nothing may be booked for it/u
        : /nobody may have it booked/u,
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
  const { types, ways } = checkConfig(full, ALL);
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
    const { types, findings } = checkConfig(design, ALL);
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

// ------------------------------------------------- the reader of SAY-BOOK

const COMPANY: CheckInput = {
  companies: [
    { name: 'north', setUp: [BUSINESS_ZONE.id, LINKED_WORKER.id, CALENDAR.id] },
  ],
};
/** Everything the check tells of an act. */
const heard = (design: Row, act: string) => {
  const { findings, hints } = checkConfig(design, COMPANY);
  return [...findings, ...hints]
    .filter(({ subject }) => subject === operation(act))
    .map(({ story }) => story)
    .join('\n');
};
const verdict = (design: Row, type: string) =>
  checkConfig(design, COMPANY).types.get(entity(type));

test('B1: a record that ends by an ordinary action gives back what is out first, on its lines too', () => {
  const ending = readerDesign('ending');
  const rental = readerDesign('rental');
  assert.match(
    heard(rental, 'rental_action_finish'),
    /no Tool may still be out/u,
  );
  // Only at the end: the action before it leads on.
  assert.doesNotMatch(heard(rental, 'rental_action_agree'), /out for it/u);
  assert.match(
    heard(ending, 'party_action_end'),
    /no Tent may still be out for one of its Tents/u,
  );
  for (const does of ['finish', 'call_off'])
    for (const on of ['it', 'one of its'])
      assert.match(
        heard(ending, `repair_action_${does}`),
        new RegExp(`nobody may still be clocked in on ${on}`, 'u'),
        does,
      );
  // One that always leads on never ends; and one whose action waits for the
  // clocks by a rule of its own says so once, by that rule.
  for (const does of ['hang_up', 'rinse_again'])
    assert.doesNotMatch(heard(ending, `wash_action_${does}`), /clocked in/u);
  assert.deepEqual(
    heard(ending, 'polish_action_buff').match(/clocked in/gu)?.length,
    1,
  );
  // What the action moves itself may be given back by that.
  assert.match(
    heard(readerDesign('moved'), 'trip_action_end'),
    /The action moves it itself; whether it is given back by that is not followed/u,
  );
  assert.equal(verdict(readerDesign('bikes'), 'hire'), 'holds');
});
test('B2: a thing that is out past its hours is told at Hold, Change hours and Exchange', () => {
  for (const does of ['hold', 'change_interval', 'exchange', 'start'])
    assert.match(
      heard(full, `watch_lamp_${does}`),
      /may not still be out with somebody else/u,
      does,
    );
  assert.doesNotMatch(heard(full, 'watch_lamp_confirm'), /still be out/u);
  assert.match(
    heard(full, 'watch_lamp_start'),
    /nobody else may have the Lamp until the new end/u,
  );
});
test('S1: two lists of answers that share none are a fault, once; two boxes that are typed are none', () => {
  const design = readerDesign('twoLists');
  assert.equal(verdict(design, 'hire'), 'doesNotHold');
  const [only, ...more] = checkConfig(design, COMPANY).findings.filter(
    ({ answer, subject }) =>
      answer === 'doesNotHold' && subject.includes('custom_hire'),
  );
  assert.deepEqual(
    [only?.subject, only?.question, more.length],
    [operation('hire_bike_hold'), 'what', 0],
  );
  assert.match(only!.story, /a list of answers of its own/u);
  assert.equal(verdict(readerDesign('bothTyped'), 'hire'), 'holds');
  // Beside a check of the company the limit is not held against it.
  assert.equal(verdict(readerDesign('checked'), 'hire'), 'notKnown');
  assert.match(
    heard(readerDesign('checked'), 'hire_bike_hold'),
    /has a say in “Size” too/u,
  );
});
test('S1: a list and a typed box, and a list that shares an answer', () => {
  const swap = (work: (thing: Row, own: Row) => void) => {
    const design = structuredClone(readerDesign('twoLists'));
    const typeOf = (local: string) =>
      (design.fields as Row[]).find((one) => one.fieldId === field(local))!;
    work(typeOf('bike_size'), typeOf('hire_size'));
    return design;
  };
  assert.match(
    heard(
      swap((bike) => (bike.fieldType = { kind: 'textFieldType' })),
      'hire_bike_hold',
    ),
    /can ever say the same is not followed/u,
  );
  const shared = swap((bike, hire) => {
    const [first] = (hire.fieldType as { options: Row[] }).options;
    (bike.fieldType as { options: Row[] }).options.push(first!);
  });
  assert.doesNotMatch(heard(shared, 'hire_bike_hold'), /list of answers/u);
});
test('S2: the hours that may not be over are those of one that is not out', () => {
  assert.match(
    heard(lamp, 'watch_lamp_change_interval'),
    /the hours of a Lamp that is only held or confirmed may not be over/u,
  );
});
test('How long a hold lasts is told as it was set', () => {
  for (const [seconds, words] of [
    [1, '1 second'],
    [20, '20 seconds'],
    [60, '1 minute'],
    [90, '90 seconds'],
    [900, '15 minutes'],
  ] as const) {
    const [first, second] = [type('Lamp'), type('Watch')];
    const design = bookingDesign([
      ...[first, second],
      books('watch', 'lamp', 'lamp', undefined, seconds),
    ]);
    assert.match(
      heard(design, 'watch_lamp_confirm'),
      new RegExp(`confirmed within ${words}, and`, 'u'),
    );
  }
});
test('A clock at a stage that nothing leads to is a fault; its twin is none', () => {
  assert.equal(verdict(readerDesign('nowhere'), 'repair'), 'doesNotHold');
  assert.equal(verdict(readerDesign('onTheStand'), 'repair'), 'holds');
});

test('what a step of a record took is given back before the record ends, where an action does that', () => {
  const OFF = operation('tour_action_write_off');
  const asks = (name: Parameters<typeof readerDesign>[0]) =>
    together(readerDesign(name))
      .acts.get(OFF)!
      .needs.filter(({ refusal }) => refusal === 'MODULE_RECORD_STILL_HAS');
  const [only, ...more] = asks('took');
  assert.equal(more.length, 0);
  assert.match(only!.says, /the Sledge that “Go” took has to be given back/u);
  assert.match(only!.cure, /Press “Return” first/u);
  // Whether somebody sets the sledge free by hand is not followed, so the action
  // is never told as good there.
  const said = (name: Parameters<typeof readerDesign>[0]) =>
    told(readerDesign(name), OFF).map(([answer]) => answer);
  assert.deepEqual(said('took'), ['notKnown']);
  // A step proposed by a company's rule might never run. It is no guaranteed
  // Return on the alternative route to an end.
  const proposed = structuredClone(readerDesign('took')) as Row;
  const move = (proposed.stateMachines as Row[])
    .flatMap((machine) => machine.transitions as Row[])
    .find(
      (one) => one.label === 'Return' && JSON.stringify(one).includes('tour'),
    )!;
  assert.ok(move);
  const [fetch] = move.linkedSteps as Row[];
  assert.equal(fetch!.operationId, operation('sledge_action_fetch'));
  move.linkedSteps = [
    { ...fetch, rule: { logicBlockId: 'choice', port: 'when' } },
  ];
  assert.deepEqual(
    together(proposed)
      .acts.get(OFF)!
      .needs.filter(({ refusal }) => refusal === 'MODULE_RECORD_STILL_HAS'),
    [],
  );
  // A lock-out is worse than a miss: with no way back it ends with the sledge out.
  assert.deepEqual(asks('tookForGood'), []);
  for (const twin of ['tookForGood', 'tookAndHome'] as const)
    assert.deepEqual(said(twin), [], twin);
});
