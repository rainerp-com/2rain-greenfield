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
import { BUSINESS_ZONE } from '../../packages/canonical-model/src/config-blocks-booking.js';
import { sayWay } from '../helpers/config-ways.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  beaconVoyage,
  bookingDesign,
  conditionless,
  lampWatch,
} from '../helpers/config-booking.js';
import {
  hour,
  fromNow,
  hours,
  hoursUntil,
  watchesOf,
  type Values,
} from '../helpers/config-booking-world.js';
import { entity, operation, role } from '../helpers/config-made-up.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
  type Run,
} from '../helpers/config-world.js';

interface Desk extends ReturnType<typeof watchesOf> {
  readonly world: ConfigWorld;
  readonly design: Row;
  readonly note: (words: string) => void;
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
          ...{ ...desk, world, driver, design: made },
          note: (words) => t.diagnostic(words),
          tries: async (what, type, does, recordId, given, code, who) => {
            const said = await desk.press(type, does, recordId, given, who);
            const id = operation(`${type}_${does}`);
            many += 1;
            t.diagnostic(`${type} ${does}, ${what}: ${said.slice(0, 200)}`);
            if (code === null ? said !== 'succeeded' : !said.includes(code))
              no.push(`${id}, ${what}: ${said}`);
            else if (
              code !== null &&
              BY_STAGE.has(code) &&
              !acts.get(id)!.needs.some(({ refusal }) => refusal === code)
            ) {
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

at(
  'a lamp goes out and comes back',
  () => bookingDesign(lampWatch()),
  async ({ make, tries, press, pin, booked, later, noZone }) => {
    const [HOLD, CONFIRM, CANCEL] = [
      'lamp_hold',
      'lamp_confirm',
      'lamp_cancel',
    ];
    const [CHANGE, START, BACK] = [
      ...(['lamp_change_interval', 'lamp_start', 'lamp_return'] as const),
    ];
    const lamp = await make('lamp');
    const watch = await make('watch');
    const pinned = () => pin(watch, 'watch', 'lamp');
    const held = async (interval: Values, of = watch, thing = lamp) =>
      tries(
        'all there',
        'watch',
        HOLD!,
        of,
        {
          ...{ resourceId: thing, quantity: '1', interval },
        },
        null,
      );
    const on = (
      what: string,
      does: string,
      given: Values,
      code: string | null,
    ) => tries(what, 'watch', does, watch, given, code);

    // Held, and confirmed.
    await held(hours(5));
    await on(
      'no booking named',
      CONFIRM!,
      without(await pinned(), 'bookingId'),
      'booking.endpointUnavailable',
    );
    await on(
      'not as it was read',
      CONFIRM!,
      without(await pinned(), 'bookingRevision'),
      'booking.staleRevision',
    );
    await on('only held', START, await pinned(), 'booking.invalidStart');
    await on('only held', BACK, await pinned(), 'booking.invalidState');
    await later(16);
    await on('too late', CONFIRM!, await pinned(), 'booking.closed');
    await later(0);
    await held(hours(5));
    // The booking keeps the zone from then on.
    await on('all there', CONFIRM!, await pinned(), null);
    await on(
      'confirmed already',
      CONFIRM!,
      await pinned(),
      'booking.invalidState',
    );

    // Other hours.
    const other = { ...(await pinned()), interval: hours(6) };
    await on(
      'no hours',
      CHANGE,
      without(other, 'interval'),
      'booking.invalidInterval',
    );
    await on(
      'no booking named',
      CHANGE,
      without(other, 'bookingId'),
      'booking.endpointUnavailable',
    );
    await on(
      'not as it was read',
      CHANGE,
      without(other, 'bookingRevision'),
      'booking.staleRevision',
    );
    await on(
      'the end first',
      CHANGE,
      { ...other, interval: hours(6, '12:00', '10:00') },
      'booking.elapsedInterval',
    );
    await on(
      'a day gone by',
      CHANGE,
      { ...other, interval: hours(-2, '10:00', '12:00', 5) },
      'booking.startInPast',
    );
    const second = await make('watch');
    await held(hours(8), second);
    await on(
      'hours of another watch',
      CHANGE,
      { ...other, interval: hours(8) },
      'booking.noLongerAvailable',
    );
    await on('all there', CHANGE, other, null);

    // Handed over, not before its hours.
    await on('days before', START, await pinned(), 'booking.invalidStart');
    await on('all there', CANCEL!, await pinned(), null);
    await on('cancelled', CANCEL!, await pinned(), 'booking.closed');
    await on(
      'cancelled',
      CHANGE,
      { ...(await pinned()), interval: hours(6) },
      'booking.closed',
    );
    await on('cancelled', START, await pinned(), 'booking.closed');
    await held(fromNow());
    await on('all there', CONFIRM!, await pinned(), null);
    const minutesAgo = (many: number) =>
      new Date(Date.now() - many * 60_000).toISOString();
    await on(
      'no booking named',
      START,
      without(await pinned(), 'bookingId'),
      'booking.endpointUnavailable',
    );
    await on(
      'not as it was read',
      START,
      without(await pinned(), 'bookingRevision'),
      'booking.staleRevision',
    );
    await on(
      'a time to come',
      START,
      { ...(await pinned()), effectiveAt: minutesAgo(-60), reason: 'x' },
      'booking.effectiveTimeOutsideBound',
    );
    await on(
      'three days ago',
      START,
      { ...(await pinned()), effectiveAt: minutesAgo(3 * 1440), reason: 'x' },
      'booking.effectiveTimeOutsideBound',
    );
    await on(
      'no note',
      START,
      {
        ...(await pinned()),
        effectiveAt: new Date(Date.now() - 1).toISOString(),
      },
      'booking.backdateReasonRequired',
    );
    for (const [type, id] of [
      ['watch', watch],
      ['lamp', lamp],
    ] as const)
      await tries(
        'booked',
        type,
        'archive',
        id,
        undefined,
        'MODULE_ARCHIVE_BOOKED',
      );
    await on('all there', START, await pinned(), null);
    await on('out', CANCEL!, await pinned(), 'booking.invalidState');
    await on(
      'another start',
      CHANGE,
      { ...(await pinned()), interval: hours(1, '09:00', '12:00', 3) },
      'booking.startHandedOver',
    );

    // Back, late, and once more.
    await on(
      'no booking named',
      BACK,
      without(await pinned(), 'bookingId'),
      'booking.endpointUnavailable',
    );
    await on(
      'not as it was read',
      BACK,
      without(await pinned(), 'bookingRevision'),
      'booking.staleRevision',
    );
    await on(
      'no note',
      BACK,
      {
        ...(await pinned()),
        effectiveAt: new Date(Date.now() - 1).toISOString(),
      },
      'booking.backdateReasonRequired',
    );
    await on(
      'before it went out',
      BACK,
      { ...(await pinned()), effectiveAt: minutesAgo(600), reason: 'x' },
      'booking.inconsistentTimeline',
    );
    // Still out when the next one comes for it.
    await tries(
      'all there',
      'watch',
      CONFIRM!,
      second,
      await pin(second, 'watch', 'lamp'),
      null,
    );
    await later(hoursUntil(8, '10:30'));
    await tries(
      'still out',
      'watch',
      START,
      second,
      await pin(second, 'watch', 'lamp'),
      'booking.capacityTaken',
    );
    await on('all there', BACK, await pinned(), null);
    await on('back already', BACK, await pinned(), 'booking.closed');
    await tries(
      'all there',
      'watch',
      START,
      second,
      await pin(second, 'watch', 'lamp'),
      null,
    );
    await tries(
      'all there',
      'watch',
      BACK,
      second,
      await pin(second, 'watch', 'lamp'),
      null,
    );
    // Nobody came for it, and it is days later.
    await held(hours(12));
    await on('all there', CONFIRM!, await pinned(), null);
    await later(hoursUntil(16));
    await on('over for days', START, await pinned(), 'booking.closed');
    assert.equal((await booked(watch, 'watch', 'lamp')).state, 'noShow');
    await noZone();
    assert.equal(await press('watch', 'archive', watch), 'succeeded');
  },
);

at(
  'every way for a lamp',
  () => bookingDesign(lampWatch()),
  async ({ walk, design, note }) => {
    const { types, ways } = checkConfig(conditionless(design), {
      companies: [{ name: 'north', setUp: [BUSINESS_ZONE.id] }],
    });
    assert.equal(types.get(entity('watch')), 'holds');
    const own = ways.get(entity('watch'))!;
    const done = new Set(own.flat().map(({ act }) => act.actId));
    for (const does of [
      'hold',
      'confirm',
      'cancel',
      'change_interval',
      'start',
      'return',
    ])
      assert.ok(done.has(operation(`watch_lamp_${does}`)), does);
    note(`${String(own.length)} ways`);
    for (const way of own)
      assert.equal(await walk(way, { lamp: 'lamp' }), null, sayWay(way));
  },
);

at(
  'a beacon that is not free any more',
  () => bookingDesign(beaconVoyage({ release: true })),
  async ({ make, press, tries, pin, edit }) => {
    const [HOLD, CONFIRM] = ['beacon_hold', 'beacon_confirm'];
    const beacon = await make('beacon', { harbour: 'North' });
    const voyage = await make('voyage', { harbour: 'North' });
    const day = hour(5).slice(0, 10);
    assert.equal(await press('voyage', 'action_agree', voyage), 'succeeded');
    const on = async (what: string, code: string | null) =>
      tries(
        what,
        'voyage',
        CONFIRM!,
        voyage,
        await pin(voyage, 'voyage', 'beacon'),
        code,
      );
    await tries(
      'all there',
      'voyage',
      HOLD!,
      voyage,
      { resourceId: beacon, quantity: '1', interval: hours(5) },
      null,
    );
    assert.equal(await press('beacon', 'action_break', beacon), 'succeeded');
    await on('it broke', 'booking.resourceBlocked');
    assert.equal(await press('beacon', 'action_mend', beacon), 'succeeded');
    await edit('voyage', voyage, { harbour: 'South' });
    await on('another harbour', 'booking.resourceIneligible');
    await edit('voyage', voyage, { harbour: 'North' });
    const rest = await make('rest', { from: day, to: day }, { beacon });
    await on('a day off since', 'booking.resourceTimeOff');
    await edit('rest', rest, {
      from: hour(20).slice(0, 10),
      to: hour(20).slice(0, 10),
    });
    await tries(
      'something is booked',
      'voyage',
      'action_call_off',
      voyage,
      undefined,
      'MODULE_MOVE_BOOKINGS_OPEN',
    );
    await tries(
      'something is booked',
      'voyage',
      'action_end',
      voyage,
      undefined,
      'MODULE_MOVE_BOOKINGS_OPEN',
    );
    await on('all there', null);
    await tries(
      'all there',
      'voyage',
      'beacon_cancel',
      voyage,
      await pin(voyage, 'voyage', 'beacon'),
      null,
    );
    await tries(
      'all there',
      'voyage',
      HOLD!,
      voyage,
      { resourceId: beacon, quantity: '1', interval: hours(5) },
      null,
    );
    assert.equal(
      await press(
        'voyage',
        'beacon_cancel',
        voyage,
        await pin(voyage, 'voyage', 'beacon'),
      ),
      'succeeded',
    );
    await tries('all there', 'voyage', 'action_end', voyage, undefined, null);
  },
);
