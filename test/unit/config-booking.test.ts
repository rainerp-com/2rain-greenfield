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
  lampWatch,
} from '../helpers/config-booking.js';
import { operation, role } from '../helpers/config-made-up.js';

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
