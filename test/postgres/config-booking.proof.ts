/**
 * SAY-BOOK: what the booking engine states, pressed. With everything there an
 * act goes; without each thing it is stated to need it is refused, and by the
 * code that the statement gives. By hand, on made-up types that no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  beaconVoyage,
  bookingDesign,
  lampWatch,
} from '../helpers/config-booking.js';
import {
  hour,
  hours,
  watchesOf,
  type Values,
} from '../helpers/config-booking-world.js';
import { operation, role } from '../helpers/config-made-up.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
  type Run,
} from '../helpers/config-world.js';

interface Desk extends ReturnType<typeof watchesOf> {
  readonly world: ConfigWorld;
  readonly driver: ConfigDriver;
  /** Pressed: it goes, or is refused by a code that is stated for that act. */
  readonly tries: (
    what: string,
    type: string,
    does: string,
    recordId: string,
    given: Values | undefined,
    code: string | null,
    who?: Run,
  ) => Promise<void>;
}
/** Refusals for where the record, or its booking, stands. */
const BY_STAGE = new Set([
  'booking.ownerStateNotAllowed',
  'booking.ownerCancelled',
  'booking.invalidState',
  'booking.closed',
]);
const at = (
  name: string,
  design: () => Row,
  work: (desk: Desk) => Promise<void>,
) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const made = design();
    const { acts } = together(made);
    const no: string[] = [];
    let many = 0;
    await withConfigWorld(
      `booking-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      made,
      hireRelease(made),
      async (world) => {
        const driver = new ConfigDriver(world, made, checkConfig(made), true);
        const desk = watchesOf(world, driver);
        await work({
          ...{ ...desk, world, driver },
          tries: async (what, type, does, recordId, given, code, who) => {
            const said = await desk.press(type, does, recordId, given, who);
            const id = operation(`${type}_${does}`);
            many += 1;
            t.diagnostic(`${type} ${does}, ${what}: ${said.slice(0, 200)}`);
            if (code === null ? said !== 'succeeded' : !said.includes(code))
              no.push(`${id}, ${what}: ${said}`);
            else if (code !== null && BY_STAGE.has(code)) {
              // It is stated by where the act begins, and by no need.
              const { from } = acts.get(id)!;
              const now =
                (await desk.stage(type, recordId)) ??
                (await desk.bookingStage(type, does, recordId));
              if (!from || from.includes(now))
                no.push(`${id}, ${what}: it should go from ${now}`);
            } else if (
              code !== null &&
              !acts.get(id)!.needs.some(({ refusal }) => refusal === code)
            )
              no.push(`${id}, ${what}: ${code} is stated by nobody`);
          },
        });
      },
    );
    t.diagnostic(`${String(many)} presses`);
    assert.deepEqual(no, []);
  });

const without = (given: Values, key: string): Values =>
  Object.fromEntries(Object.entries(given).filter(([one]) => one !== key));

at(
  'a lamp for a watch',
  () =>
    bookingDesign([
      ...lampWatch(),
      role('blind', 'Blind keeper', [
        'watch_read',
        'watch_create',
        'watch_update',
      ]),
    ]),
  async ({ make, tries, world, zone, noZone }) => {
    const lamp = await make('lamp');
    const watch = await make('watch');
    const all = { resourceId: lamp, quantity: '1', interval: hours(5) };
    for (const [what, given, code] of [
      ['no lamp', without(all, 'resourceId'), 'booking.endpointUnavailable'],
      ['no hours', without(all, 'interval'), 'booking.invalidInterval'],
      ['no number', without(all, 'quantity'), 'booking.invalidQuantity'],
      ['two of one', { ...all, quantity: '2' }, 'booking.invalidQuantity'],
      [
        'the end first',
        { ...all, interval: hours(5, '12:00', '10:00') },
        'booking.elapsedInterval',
      ],
      [
        'a day gone by',
        { ...all, interval: hours(-2, '10:00', '12:00', 5) },
        'booking.startInPast',
      ],
      ['all there', all, null],
      ['a second one', { ...all, interval: hours(9) }, 'booking.slotOccupied'],
    ] as const)
      await tries(what, 'watch', 'lamp_hold', watch, given as Values, code);
    const other = await make('watch');
    await tries(
      'the same hours',
      'watch',
      'lamp_hold',
      other,
      all,
      'booking.noLongerAvailable',
    );
    const blind = world.people.get('somebody with the role “Blind keeper”')!;
    await tries(
      'may not see lamps',
      'watch',
      'lamp_hold',
      other,
      { ...all, interval: hours(9) },
      'booking.endpointUnavailable',
      blind,
    );
    await zone('America/New_York');
    const gap = { start: '2027-03-14T02:30', end: '2027-03-15T02:30' };
    await tries(
      ...(['no such hour', 'watch', 'lamp_hold', other] as const),
      { ...all, interval: { kind: 'time', ...gap } },
      'booking.unresolvedBoundary',
    );
    await noZone();
    await tries(
      'no time zone',
      'watch',
      'lamp_hold',
      other,
      { ...all, interval: hours(9) },
      'booking.endpointUnavailable',
    );
  },
);

at(
  'a beacon for a voyage',
  () => bookingDesign(beaconVoyage()),
  async ({ make, press, tries }) => {
    const HELD = 'beacon_hold';
    const beacon = await make('beacon', { harbour: 'North' });
    const all = { resourceId: beacon, quantity: '1', interval: hours(5) };
    const voyage = await make('voyage', { harbour: 'North' });
    await tries(
      'not agreed yet',
      'voyage',
      HELD,
      voyage,
      all,
      'booking.ownerStateNotAllowed',
    );
    assert.equal(await press('voyage', 'action_agree', voyage), 'succeeded');
    await tries(
      'outside its hours',
      'voyage',
      HELD,
      voyage,
      { ...all, interval: hours(5, '10:00', '20:00') },
      'booking.outsideWorkingCalendar',
    );
    const south = await make('beacon', { harbour: 'South' });
    await tries(
      'of another harbour',
      'voyage',
      HELD,
      voyage,
      { ...all, resourceId: south },
      'booking.resourceIneligible',
    );
    const down = await make('beacon', { harbour: 'North' });
    assert.equal(await press('beacon', 'action_break', down), 'succeeded');
    await tries(
      'one that is down',
      'voyage',
      HELD,
      voyage,
      { ...all, resourceId: down },
      'booking.resourceBlocked',
    );
    const day = hour(5).slice(0, 10);
    const tired = await make('beacon', { harbour: 'North' });
    await make('rest', { from: day, to: day }, { beacon: tired });
    await tries(
      'on its day off',
      'voyage',
      HELD,
      voyage,
      { ...all, resourceId: tired },
      'booking.resourceTimeOff',
    );
    const odd = await make('beacon', { harbour: 'North' });
    await make(
      'rest',
      { from: day, to: hour(3).slice(0, 10) },
      { beacon: odd },
    );
    await tries(
      'a day off that ends first',
      'voyage',
      HELD,
      voyage,
      { ...all, resourceId: odd },
      'booking.invalidResourceTimeOff',
    );
    await tries('all there', 'voyage', HELD, voyage, all, null);
    const off = await make('voyage', { harbour: 'North' });
    for (const does of ['agree', 'call_off'])
      assert.equal(await press('voyage', `action_${does}`, off), 'succeeded');
    await tries(
      'called off',
      'voyage',
      HELD,
      off,
      { ...all, interval: hours(9) },
      'booking.ownerCancelled',
    );
  },
);
