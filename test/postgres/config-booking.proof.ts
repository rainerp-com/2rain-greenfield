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
import { readerDesign } from '../helpers/config-booking-reader.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  beaconVoyage,
  bookingDesign,
  fullWatch,
  lampWatch,
  linedRound,
  wholeWatch,
} from '../helpers/config-booking.js';
import {
  hour,
  fromNow,
  hours,
  hoursUntil,
  watchesOf,
  type Values,
} from '../helpers/config-booking-world.js';
import { entity, id, operation, role } from '../helpers/config-made-up.js';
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
            const actId = operation(`${type}_${does}`);
            many += 1;
            t.diagnostic(`${type} ${does}, ${what}: ${said.slice(0, 200)}`);
            if (code === null ? said !== 'succeeded' : !said.includes(code))
              no.push(`${actId}, ${what}: ${said}`);
            else if (
              code !== null &&
              BY_STAGE.has(code) &&
              !acts.get(actId)!.needs.some(({ refusal }) => refusal === code)
            ) {
              // It is stated by where the act begins, in the stages of its
              // record or in the row of its role, and by no need.
              const { from, beside = [] } = acts.get(actId)!;
              const now = await desk.stage(type, recordId);
              const booking = await desk
                .bookingStage(type, does, recordId)
                .catch(() => `${beside[0]?.row ?? ''} none`);
              if (
                !(from && !from.includes(now ?? '')) &&
                beside.every((one) => one.from?.includes(booking) ?? true)
              )
                no.push(
                  `${actId}, ${what}: it should go from ${now ?? 'there'}, ${booking}`,
                );
            } else if (
              code !== null &&
              !acts.get(actId)!.needs.some(({ refusal }) => refusal === code)
            )
              no.push(`${actId}, ${what}: ${code} is stated by nobody`);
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
  async ({ walk, make, design, note }) => {
    const { types, ways } = checkConfig(design, {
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
      assert.equal(await walk(way, () => make('lamp')), null, sayWay(way));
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

at(
  'every way for a lamp with all there is',
  () => bookingDesign(fullWatch()),
  async ({ walk, make, design, note }) => {
    const { types, ways } = checkConfig(design, {
      companies: [{ name: 'north', setUp: [BUSINESS_ZONE.id] }],
    });
    assert.equal(types.get(entity('watch')), 'holds');
    const [sort, own] = [await make('make'), ways.get(entity('watch'))!];
    note(`${String(own.length)} ways`);
    for (const way of own)
      assert.equal(
        await walk(way, () => make('lamp', {}, { make: sort })),
        null,
        sayWay(way),
      );
  },
);

at(
  'a lamp that is exchanged',
  () => bookingDesign(fullWatch()),
  async ({ make, tries, pin }) => {
    const [oil, gas] = [await make('make'), await make('make')];
    const lampOf = (sort: string) => make('lamp', {}, { make: sort });
    const [lamp, other, strange, busy] = [
      ...[await lampOf(oil), await lampOf(oil)],
      ...[await lampOf(gas), await lampOf(oil)],
    ] as [string, string, string, string];
    const [watch, second] = [await make('watch'), await make('watch')];
    const hold = (of: string, resourceId: string) =>
      tries(
        'all there',
        'watch',
        'lamp_hold',
        of,
        {
          ...{ resourceId, quantity: '1', interval: hours(5) },
        },
        null,
      );
    const all = async (): Promise<Values> => ({
      ...(await pin(watch, 'watch', 'lamp')),
      ...{ replacementResourceId: other, reason: 'It smokes' },
    });
    const on = (what: string, given: Values, code: string | null) =>
      tries(what, 'watch', 'lamp_exchange', watch, given, code);
    await hold(watch, lamp);
    await hold(second, busy);
    for (const [key, code] of [
      ['bookingId', 'booking.endpointUnavailable'],
      ['bookingRevision', 'booking.staleRevision'],
      ['replacementResourceId', 'booking.endpointUnavailable'],
      ['reason', 'booking.exchangeReasonRequired'],
    ] as const)
      await on(`no ${key}`, without(await all(), key), code);
    await on(
      'the same one',
      { ...(await all()), replacementResourceId: lamp },
      'booking.invalidSwap',
    );
    await on(
      'of another make',
      { ...(await all()), replacementResourceId: strange },
      'booking.exchangeOtherKind',
    );
    await on(
      'of another watch',
      { ...(await all()), replacementResourceId: busy },
      'booking.noLongerAvailable',
    );
    await on('all there', await all(), null);
    await tries(
      'all there',
      'watch',
      'lamp_cancel',
      watch,
      await pin(watch, 'watch', 'lamp'),
      null,
    );
    await on(
      'cancelled',
      { ...(await all()), replacementResourceId: lamp },
      'booking.closed',
    );
  },
);

at(
  'what is recorded of a lamp that is out',
  () => bookingDesign(fullWatch()),
  async ({ make, tries, press, pin, entry, later }) => {
    const sort = await make('make');
    const lamp = await make('lamp', {}, { make: sort });
    const watch = await make('watch');
    const pinned = () => pin(watch, 'watch', 'lamp');
    const last = (kind: 'use' | 'pause') => entry(watch, 'watch', 'lamp', kind);
    const on = (
      what: string,
      does: string,
      given: Values,
      code: string | null,
    ) => tries(what, 'watch', `lamp_${does}`, watch, given, code);
    const each = async (
      does: string,
      given: () => Promise<Values>,
      codes: Readonly<Record<string, string>>,
    ) => {
      for (const [key, code] of Object.entries(codes))
        await on(`no ${key}`, does, without(await given(), key), code);
    };
    const PIN = {
      bookingId: 'booking.endpointUnavailable',
      bookingRevision: 'booking.staleRevision',
    };
    const why = { reason: 'So it was' };
    const ago = (minutes: number) =>
      new Date(Date.now() - minutes * 60_000).toISOString();
    const down = async () => ({
      ...(await pinned()),
      ...why,
      pauseReason: 'serviceInterrupted',
    });
    const stop = async () => ({
      ...(await pinned()),
      ...why,
      pauseReason: 'operatorRequested',
    });
    const gone = async () => ({
      ...(await pinned()),
      pauseReason: 'collected',
    });

    await on(
      'all there',
      'hold',
      { resourceId: lamp, quantity: '1', interval: fromNow(4) },
      null,
    );
    await on('all there', 'confirm', await pinned(), null);
    for (const [does, given] of [
      ['down', down],
      ['charge_stop', stop],
      ['collected', gone],
    ] as const)
      await on('not out', does, await given(), 'booking.invalidState');
    await on('all there', 'start', await pinned(), null);

    // Down, and working again.
    await later(60);
    for (const [does, given] of [
      ['down', down],
      ['charge_stop', stop],
      ['collected', gone],
    ] as const)
      await each(does, given, { ...PIN, pauseReason: 'booking.invalidPause' });
    await on(
      'to come',
      'down',
      { ...(await down()), effectiveAt: ago(-600) },
      'booking.effectiveTimeOutsideBound',
    );
    await on(
      'before it went out',
      'down',
      { ...(await down()), effectiveAt: ago(600) },
      'booking.inconsistentTimeline',
    );
    await on(
      'no note',
      'down',
      { ...without(await down(), 'reason'), effectiveAt: ago(0) },
      'booking.backdateReasonRequired',
    );
    await on('all there', 'down', await down(), null);
    await each('works_again', pinned, PIN);
    await later(120);
    await on('all there', 'works_again', await pinned(), null);
    await on('all there', 'down', await down(), null);
    const off = async () => ({ ...(await last('pause')), ...why, void: true });
    await each('down_undo', off, {
      ...PIN,
      evidenceId: 'booking.staleEvidence',
      evidenceRevision: 'booking.staleEvidence',
      reason: 'booking.correctionReasonRequired',
      void: 'booking.invalidCorrection',
    });
    await on('all there', 'down_undo', await off(), null);

    // No charge, charged again, collected, and put right.
    await on('all there', 'charge_stop', await stop(), null);
    await each('charge_go_on', pinned, PIN);
    await later(180);
    await on('all there', 'charge_go_on', await pinned(), null);
    await on('all there', 'charge_stop', await stop(), null);
    await later(240);
    await on('all there', 'collected', await gone(), null);
    await on(
      'collected already',
      'exchange',
      {
        ...(await pinned()),
        ...why,
        replacementResourceId: await make('lamp', {}, { make: sort }),
      },
      'booking.collectedAlready',
    );
    const moment = async () => ({
      ...(await last('pause')),
      ...why,
      void: true,
    });
    await each('correct_moment', moment, {
      ...PIN,
      evidenceId: 'booking.invalidCorrection',
      evidenceRevision: 'booking.staleEvidence',
      reason: 'booking.correctionReasonRequired',
      void: 'booking.invalidCorrection',
    });
    await on(
      'before the charge stopped',
      'correct_moment',
      { ...without(await moment(), 'void'), start: ago(-90) },
      'booking.momentOrder',
    );
    await on('all there', 'correct_moment', await moment(), null);

    // Back, and that put right.
    await on('all there', 'return', await pinned(), null);
    const never = async () => ({
      ...(await last('use')),
      ...why,
      takeBack: true,
    });
    await each('correct', never, {
      ...PIN,
      evidenceId: 'booking.staleEvidence',
      evidenceRevision: 'booking.staleEvidence',
      reason: 'booking.correctionReasonRequired',
      takeBack: 'booking.invalidCorrection',
    });
    const end = async (at: string) => ({
      ...without(await never(), 'takeBack'),
      end: at,
    });
    await on(
      'back before it went',
      'correct',
      await end(ago(600)),
      'booking.inconsistentTimeline',
    );
    await on(
      'to come',
      'correct',
      await end(ago(-900)),
      'booking.effectiveTimeOutsideBound',
    );
    await on('all there', 'correct', await never(), null);
    await on('all there', 'return', await pinned(), null);
    const next = await make('watch');
    const [HOLD, CONFIRM, START] = ['lamp_hold', 'lamp_confirm', 'lamp_start'];
    assert.equal(
      await press('watch', HOLD!, next, {
        resourceId: lamp,
        quantity: '1',
        interval: fromNow(4),
      }),
      'succeeded',
    );
    for (const does of [CONFIRM!, START!])
      assert.equal(
        await press('watch', does, next, await pin(next, 'watch', 'lamp')),
        'succeeded',
      );
    await on(
      'with somebody else since',
      'correct',
      await never(),
      'booking.capacityTaken',
    );
  },
);

at(
  'a lamp that goes out late',
  () => bookingDesign(fullWatch()),
  async ({ make, tries, pin, later, press }) => {
    const lamp = await make('lamp', {}, { make: await make('make') });
    const watch = await make('watch');
    const pinned = () => pin(watch, 'watch', 'lamp');
    const on = async (what: string, more: Values, code: string | null) =>
      tries(
        what,
        'watch',
        'lamp_start',
        watch,
        { ...(await pinned()), ...more },
        code,
      );
    const booked = hours(2);
    for (const [does, given] of [
      ['hold', { resourceId: lamp, quantity: '1', interval: booked }],
      ['confirm', undefined],
    ] as const)
      assert.equal(
        await press('watch', `lamp_${does}`, watch, given ?? (await pinned())),
        'succeeded',
      );
    await later(hoursUntil(3));
    await on('no new end', {}, 'booking.invalidStart');
    await on(
      'an earlier end',
      { interval: { ...booked, end: hour(1) } },
      'booking.elapsedInterval',
    );
    await on(
      'another start',
      { interval: { ...booked, start: hour(2, '09:00'), end: hour(5) } },
      'booking.startInPast',
    );
    await on(
      'a later start',
      { interval: { ...booked, start: hour(4), end: hour(5) } },
      'booking.newEndOnly',
    );
    await on('all there', { interval: { ...booked, end: hour(5) } }, null);
  },
);

at(
  'lines that book',
  () => bookingDesign(linedRound()),
  async ({ make, tries, press, pin }) => {
    const LINE = 'round_lines';
    const round = await make('round');
    const line = async (at = round) =>
      make(
        LINE,
        { line_number: String((number += 1)), street: 'High Street' },
        { parent: at },
      );
    let number = 0;
    const horn = await make('horn', { places: '2' });
    const hold = async (
      what: string,
      thing: string,
      interval: Values,
      code: string | null,
      role = 'horn',
    ) => {
      const id = await line();
      await tries(
        what,
        LINE,
        `${role}_hold`,
        id,
        { resourceId: thing, quantity: '1', interval },
        code,
      );
      return id;
    };
    // Two may have it at once, and no third.
    const first = await hold('all there', horn, hours(5), null);
    const second = await hold('all there, a second', horn, hours(5), null);
    await hold('a third', horn, hours(5), 'booking.noLongerAvailable');
    // While it is checked it is booked for later, and not from now on.
    const checked = await make('horn');
    assert.equal(await press('horn', 'action_check', checked), 'succeeded');
    await hold('checked now', checked, fromNow(), 'booking.resourceBlocked');
    const later = await hold('all there, for later', checked, hours(5), null);
    await tries(
      'all there',
      LINE,
      'horn_confirm',
      later,
      await pin(later, LINE, 'horn'),
      null,
    );
    // One that says itself that it is torn.
    const option = (one: string) => id(`option.custom_flag_state_${one}`);
    await hold(
      'a torn one',
      await make('flag', { state: option('torn') }),
      hours(5),
      'booking.resourceBlocked',
      'flag',
    );
    const flagged = await hold(
      'all there',
      await make('flag', { state: option('whole') }),
      hours(5),
      null,
      'flag',
    );
    // What its lines booked keeps the round from being called off.
    await tries(
      'its lines have something',
      'round',
      'action_call_off',
      round,
      undefined,
      'MODULE_MOVE_BOOKINGS_OPEN',
    );
    for (const [of, role] of [
      [first, 'horn'],
      [second, 'horn'],
      [later, 'horn'],
      [flagged, 'flag'],
    ] as const)
      await tries(
        'all there',
        LINE,
        `${role}_cancel`,
        of,
        await pin(of, LINE, role),
        null,
      );
    await tries(
      'all there',
      'round',
      'action_call_off',
      round,
      undefined,
      null,
    );
  },
);

at(
  'checked when it is handed over',
  () => bookingDesign(linedRound()),
  async ({ make, tries, press, pin }) => {
    const LINE = 'round_lines';
    const id = await make(
      LINE,
      { line_number: '1', street: 'High Street' },
      { parent: await make('round') },
    );
    const horn = await make('horn');
    const pinned = () => pin(id, LINE, 'horn');
    assert.equal(
      await press(LINE, 'horn_hold', id, {
        resourceId: horn,
        quantity: '1',
        interval: fromNow(),
      }),
      'succeeded',
    );
    assert.equal(
      await press(LINE, 'horn_confirm', id, await pinned()),
      'succeeded',
    );
    assert.equal(await press('horn', 'action_check', horn), 'succeeded');
    await tries(
      'checked now',
      LINE,
      'horn_start',
      id,
      await pinned(),
      'booking.resourceBlocked',
    );
    assert.equal(await press('horn', 'action_pass', horn), 'succeeded');
    await tries('all there', LINE, 'horn_start', id, await pinned(), null);
  },
);

// ------------------------------- the cure: what the reader and the list found

/** Held and confirmed, and handed over where that is asked; all of it goes. */
const lends = async (
  { tries, pin }: Desk,
  type: string,
  role: string,
  owner: string,
  thing: string,
  interval: Values,
  acts: readonly string[] = ['confirm', 'start'],
  who?: Run,
) => {
  const given = { resourceId: thing, quantity: '1', interval };
  await tries('all there', type, `${role}_hold`, owner, given, null, who);
  for (const act of acts)
    await tries(
      'all there',
      type,
      `${role}_${act}`,
      owner,
      await pin(owner, type, role),
      null,
      who,
    );
};
/** The moment of this hour of a day, as a page gives a time that is typed. */
const typed = (days: number, at: string) =>
  new Date(`${hour(days, at)}:00-06:00`).toISOString();

at(
  'a bike that is late',
  () => readerDesign('bikes'),
  async (desk) => {
    const { make, tries, pin, later, world } = desk;
    const [bike, other] = [await make('bike'), await make('bike')];
    const [first, second, third] = [
      ...[await make('hire'), await make('hire'), await make('hire')],
    ] as [string, string, string];
    const counter = world.people.get('somebody with the role “Counter”')!;
    const change = async (
      what: string,
      of: string,
      interval: Values,
      code: string | null,
    ) =>
      tries(
        what,
        'hire',
        'bike_change_interval',
        of,
        { ...(await pin(of, 'hire', 'bike')), interval },
        code,
      );
    await lends(desk, 'hire', 'bike', third, bike, hours(6), ['confirm']);
    const began = hours(1);
    await lends(desk, 'hire', 'bike', first, bike, began, ['confirm'], counter);
    await later(hoursUntil(1));
    await tries(
      'all there',
      'hire',
      'bike_start',
      first,
      await pin(first, 'hire', 'bike'),
      null,
      counter,
    );
    // Its hours are over, and it is still out: nobody gets it, for no day.
    await later(hoursUntil(2));
    const late = 'booking.capacityTaken';
    await tries(
      'late, and wanted for a later day',
      'hire',
      'bike_hold',
      second,
      { resourceId: bike, quantity: '1', interval: hours(5) },
      late,
    );
    await change('late, and booked for another day', third, hours(7), late);
    // Whoever has it may keep it longer, though its own hours are over.
    await change('it stays longer', first, { ...began, end: hour(4) }, null);
    await later(hoursUntil(7));
    await change(
      'only confirmed, and its hours are over',
      third,
      hours(9),
      'booking.closed',
    );
    await tries(
      'another one',
      'hire',
      'bike_hold',
      second,
      { resourceId: other, quantity: '1', interval: hours(9) },
      null,
    );
    await tries(
      'all there',
      'hire',
      'bike_return',
      first,
      await pin(first, 'hire', 'bike'),
      null,
      counter,
    );
    await tries(
      'all there, now that it is back',
      'hire',
      'bike_hold',
      third,
      { resourceId: bike, quantity: '1', interval: hours(12) },
      null,
    );
  },
);

at(
  'a rental ends, and a party whose lines have tents',
  () => readerDesign('rental'),
  async (desk) => {
    const { make, tries, pin } = desk;
    const [tool, rental] = [await make('tool'), await make('rental')];
    await lends(desk, 'rental', 'tool', rental, tool, fromNow(1), ['confirm']);
    const does = async (what: string, act: string, code: string | null) =>
      tries(
        what,
        'rental',
        act,
        rental,
        act.startsWith('action')
          ? undefined
          : await pin(rental, 'rental', 'tool'),
        code,
      );
    await does('all there', 'tool_start', null);
    await does('out, and it goes on from there', 'action_agree', null);
    await does('it is out', 'action_finish', 'MODULE_MOVE_BOOKINGS_OPEN');
    await does('all there', 'tool_return', null);
    await does('all there', 'action_finish', null);
    // One that is only confirmed does not keep it from its end.
    const [next, held] = [await make('rental'), await make('tool')];
    await lends(desk, 'rental', 'tool', next, held, hours(5), ['confirm']);
    for (const act of ['action_agree', 'action_finish'])
      await tries('only confirmed', 'rental', act, next, undefined, null);
  },
);

at(
  'a party whose lines have tents',
  () => readerDesign('ending'),
  async (desk) => {
    const { make, tries, pin } = desk;
    const party = await make('party');
    const line = await make(
      'party_lines',
      { line_number: '1', place: 'The lawn' },
      { parent: party },
    );
    await lends(
      ...[desk, 'party_lines', 'tent', line, await make('tent'), fromNow(1)],
    );
    const end = (what: string, code: string | null) =>
      tries(what, 'party', 'action_end', party, undefined, code);
    await end('a line has a tent', 'MODULE_MOVE_BOOKINGS_OPEN');
    await tries(
      'all there',
      'party_lines',
      'tent_return',
      line,
      await pin(line, 'party_lines', 'tent'),
      null,
    );
    await end('all there', null);
  },
);

at(
  'a trip that brings its van back itself',
  () => readerDesign('moved'),
  async (desk) => {
    const { make, note } = desk;
    const van = await make('van');
    const trip = await make('trip', {}, { van });
    await lends(desk, 'trip', 'van', trip, van, fromNow(1));
    const moves = async (does: string, id: string) =>
      desk.driver.invoke(
        desk.driver.owner(),
        operation(`trip_action_${does}`),
        { recordId: id },
        true,
      );
    // “Not known” in the check, for it hangs on what the steps took: this one
    // went by, though the van was still booked out to it.
    assert.equal(await moves('go', trip), 'succeeded');
    note(`End: ${await moves('end', trip)}`);
  },
);

const SIZES = ['small', 'large'] as const;
at(
  'two lists of sizes that have to match',
  () => readerDesign('twoLists'),
  async ({ make, tries }) => {
    const option = (type: string, one: string) =>
      id(`option.custom_${type}_size_${one}`);
    for (const mine of SIZES)
      for (const theirs of SIZES)
        await tries(
          `hire ${mine}, bike ${theirs}`,
          'hire',
          'bike_hold',
          await make('hire', { size: option('hire', mine) }),
          {
            resourceId: await make('bike', { size: option('bike', theirs) }),
            ...{ quantity: '1', interval: hours(5) },
          },
          'booking.resourceIneligible',
        );
  },
);
at(
  'two sizes that are typed, and a return that is taken back',
  () => readerDesign('putRight'),
  async (desk) => {
    const { make, tries, pin, entry, edit, later } = desk;
    const [bike, hire] = [
      await make('bike', { size: 'Large' }),
      await make('hire', { size: 'Small' }),
    ];
    await tries(
      'another size',
      'hire',
      'bike_hold',
      hire,
      { resourceId: bike, quantity: '1', interval: fromNow(4) },
      'booking.resourceIneligible',
    );
    await edit('hire', hire, { size: 'Large' });
    await lends(desk, 'hire', 'bike', hire, bike, fromNow(4));
    await later(30);
    await tries(
      'all there',
      'hire',
      'bike_return',
      hire,
      await pin(hire, 'hire', 'bike'),
      null,
    );
    await later(60);
    const back = async (what: string, code: string | null) =>
      tries(
        what,
        'hire',
        'bike_correct',
        hire,
        {
          ...(await entry(hire, 'hire', 'bike')),
          ...{ reason: 'It is still there', takeBack: true },
        },
        code,
      );
    // Somebody booked it since, for hours that it had.
    const next = await make('hire', { size: 'Large' });
    await lends(desk, 'hire', 'bike', next, bike, hours(2), []);
    await back('booked by another since', 'booking.noLongerAvailable');
    await tries(
      'all there',
      'hire',
      'bike_cancel',
      next,
      await pin(next, 'hire', 'bike'),
      null,
    );
    await edit('hire', hire, { size: 'Small' });
    await back('another size since', 'booking.resourceIneligible');
    await edit('hire', hire, { size: 'Large' });
    await back('all there', null);
  },
);

at(
  'a lamp that somebody else has',
  () => bookingDesign(fullWatch()),
  async (desk) => {
    const { make, tries, pin, later } = desk;
    const sort = await make('make');
    const lampOf = () => make('lamp', {}, { make: sort });
    const watch = 'watch';
    const [one, two, three] = [
      ...[await make(watch), await make(watch), await make(watch)],
    ] as [string, string, string];
    const [lamp, other] = [await lampOf(), await lampOf()];
    const act = async (
      what: string,
      does: string,
      of: string,
      more: Values,
      code: string | null,
    ) =>
      tries(
        what,
        watch,
        `lamp_${does}`,
        of,
        { ...(await pin(of, watch, 'lamp')), ...more },
        code,
      );
    const why = { reason: 'So it was' };
    // One is out past its hours when another one's begin.
    await lends(desk, watch, 'lamp', one, lamp, hours(1), ['confirm']);
    await lends(
      ...[desk, watch, 'lamp', two, lamp, hours(1, '12:00', '15:00')],
      ['confirm'],
    );
    await lends(
      ...[desk, watch, 'lamp', three, other, hours(1, '10:00', '20:00')],
      ['confirm'],
    );
    await later(hoursUntil(1, '10:10'));
    await act('all there', 'start', one, {}, null);
    await act('all there', 'start', three, {}, null);
    await later(hoursUntil(1, '12:30'));
    await act(
      'the other one is late with somebody else',
      'exchange',
      three,
      { ...why, replacementResourceId: lamp },
      'booking.capacityTaken',
    );
    await act('all there', 'return', one, {}, null);
    await later(hoursUntil(1, '12:40'));
    await act(
      'it was with somebody else at that time',
      'start',
      two,
      { ...why, effectiveAt: typed(1, '12:15') },
      'booking.historicalOverlap',
    );
    await act(
      'all there, at a time when it was back',
      'start',
      two,
      { ...why, effectiveAt: typed(1, '12:35') },
      null,
    );
    await later(hoursUntil(1, '13:00'));
    await act('all there', 'return', two, {}, null);
    await later(hoursUntil(1, '13:10'));
    const swap = { ...why, replacementResourceId: lamp };
    await act(
      'the other one was with somebody else at that time',
      'exchange',
      three,
      { ...swap, effectiveAt: typed(1, '12:50') },
      'booking.historicalOverlap',
    );
    await act(
      'before it was handed over',
      'exchange',
      three,
      { ...swap, effectiveAt: typed(1, '09:00') },
      'booking.inconsistentTimeline',
    );
    await act('all there', 'exchange', three, swap, null);
  },
);

at(
  'a lamp that goes out after its hours',
  () => bookingDesign(fullWatch()),
  async (desk) => {
    const { make, tries, pin, later, zone } = desk;
    const sort = await make('make');
    const lamp = await make('lamp', {}, { make: sort });
    const watch = 'watch';
    const [late, next, old] = [
      ...[await make(watch), await make(watch), await make(watch)],
    ] as [string, string, string];
    const start = async (
      what: string,
      of: string,
      end: string,
      code: string | null,
    ) =>
      tries(
        what,
        watch,
        'lamp_start',
        of,
        {
          ...(await pin(of, watch, 'lamp')),
          interval: { ...hours(2), end },
        },
        code,
      );
    await lends(desk, watch, 'lamp', late, lamp, hours(2), ['confirm']);
    await lends(desk, watch, 'lamp', next, lamp, hours(5), ['confirm']);
    await lends(
      ...[desk, watch, 'lamp', old, await make('lamp', {}, { make: sort })],
      ...([hours(2), ['confirm']] as const),
    );
    await later(hoursUntil(3));
    await start(
      'until somebody else has it',
      late,
      hour(6),
      'booking.newEndTaken',
    );
    await zone('America/New_York');
    await start(
      'no such hour',
      late,
      '2027-03-14T02:30',
      'booking.unresolvedBoundary',
    );
    await zone('America/Regina');
    await start('all there', late, hour(4), null);
    await later(hoursUntil(40));
    await start('far too late', old, hour(42), 'booking.closed');
  },
);

at(
  'a new end, by who may not change the hours',
  () =>
    bookingDesign([
      ...fullWatch(),
      role('lender', 'Lender', [
        ...['watch_read', 'watch_create', 'watch_update', 'lamp_read'],
        'watch_bookings',
      ]),
      {
        // Customize names a role here by the key under which it is stored.
        kind: 'narrowPermission',
        roleKey: 'staff-business:lender:1f9d66ab-4511-41df-ad09-23de7b954032',
        target: {
          kind: 'operation',
          id: operation('watch_lamp_change_interval'),
        },
      },
    ]),
  async (desk) => {
    const { make, tries, pin, later, world } = desk;
    const lamp = await make('lamp', {}, { make: await make('make') });
    const watch = await make('watch');
    await lends(desk, 'watch', 'lamp', watch, lamp, hours(2), ['confirm']);
    await later(hoursUntil(3));
    const start = async (what: string, code: string | null, who?: Run) =>
      tries(
        what,
        'watch',
        'lamp_start',
        watch,
        {
          ...(await pin(watch, 'watch', 'lamp')),
          interval: { ...hours(2), end: hour(4) },
        },
        code,
        who,
      );
    await start(
      'may hand it over, and change no hours',
      'booking.newEndNotPermitted',
      world.people.get('somebody with the role “Lender”')!,
    );
    await start('all there', null);
  },
);

at(
  'what is recorded in the wrong order',
  () => bookingDesign(fullWatch()),
  async (desk) => {
    const { make, tries, pin, entry, later } = desk;
    const lamp = await make('lamp', {}, { make: await make('make') });
    const watch = await make('watch');
    const why = { reason: 'So it was' };
    const act = async (
      what: string,
      does: string,
      more: Values,
      code: string | null,
      of: () => Promise<Values> = () => pin(watch, 'watch', 'lamp'),
    ) =>
      tries(
        what,
        'watch',
        `lamp_${does}`,
        watch,
        { ...(await of()), ...more },
        code,
      );
    const last = () => entry(watch, 'watch', 'lamp', 'pause');
    const down = { ...why, pauseReason: 'serviceInterrupted' };
    const stop = { ...why, pauseReason: 'operatorRequested' };
    await lends(
      desk,
      'watch',
      'lamp',
      watch,
      lamp,
      hours(1, '08:00', '20:00'),
      ['confirm'],
    );
    await later(hoursUntil(1, '08:10'));
    await act('all there', 'start', {}, null);
    await later(hoursUntil(1, '09:00'));
    await act('all there', 'down', down, null);
    await later(hoursUntil(1, '10:00'));
    const at = (time: string) => ({ ...why, effectiveAt: typed(1, time) });
    await act(
      'before it was down',
      'works_again',
      at('08:30'),
      'booking.invalidPause',
    );
    await act('all there', 'works_again', at('09:30'), null);
    await act('all there', 'charge_stop', stop, null);
    const first = await last();
    await later(hoursUntil(1, '11:00'));
    await act(
      'before it stopped',
      'charge_go_on',
      at('09:45'),
      'booking.invalidPause',
    );
    await act('all there', 'charge_go_on', {}, null);
    await act(
      'the charge went on since',
      'correct_moment',
      {
        ...{ ...first, ...(await pin(watch, 'watch', 'lamp')) },
        ...{ evidenceRevision: 2, ...why, void: true },
      },
      'booking.correctionNotLast',
    );
    await later(hoursUntil(1, '12:00'));
    await act('all there', 'charge_stop', stop, null);
    await act(
      'within an earlier stop',
      'correct_moment',
      { ...why, start: typed(1, '10:30') },
      'booking.inconsistentTimeline',
      last,
    );
    await later(hoursUntil(1, '13:00'));
    await act(
      'before the charge stopped',
      'collected',
      { ...at('11:30'), pauseReason: 'collected' },
      'booking.momentOrder',
    );
    await act('all there', 'collected', { pauseReason: 'collected' }, null);
  },
);
at(
  'a lamp with every setting there is',
  () => bookingDesign(wholeWatch()),
  async (desk) => {
    const { make, tries } = desk;
    const sort = await make('make');
    const lamp = await make('lamp', { harbour: 'North' }, { make: sort });
    const watch = await make('watch', { harbour: 'North' });
    const hold = (what: string, interval: Values, code: string | null) =>
      tries(
        what,
        'watch',
        'lamp_hold',
        watch,
        { resourceId: lamp, quantity: '1', interval },
        code,
      );
    await hold(
      'at night',
      hours(3, '20:00', '22:00'),
      'booking.outsideWorkingCalendar',
    );
    await lends(desk, 'watch', 'lamp', watch, lamp, hours(3), ['confirm']);
  },
);
