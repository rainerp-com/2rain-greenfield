/**
 * SAY-BOOK: what the engine of clocked time states, pressed: with everything
 * there an act goes; without each thing it is refused by the code that is
 * stated. By hand, on made-up types that no code names.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { LINKED_WORKER } from '../../packages/canonical-model/src/config-blocks-clock.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  bookingDesign,
  conditionless,
  errands,
  ratedShifts,
  shifts,
} from '../helpers/config-booking.js';
import { readerDesign } from '../helpers/config-booking-reader.js';
import { clockedOf, type Values } from '../helpers/config-clock-world.js';
import { entity, id, operation, role } from '../helpers/config-made-up.js';
import { sayWay } from '../helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type Run,
} from '../helpers/config-world.js';

interface Desk extends ReturnType<typeof clockedOf> {
  readonly design: Row;
  readonly somebody: (label: string) => Run;
  /** Pressed: it goes, or is refused by a code that is stated for that act;
   * `stage`: it is stated by where the act begins. */
  readonly tries: (
    what: string,
    type: string,
    does: string,
    recordId: string,
    given: Values | undefined,
    code: string | null,
    who?: Run,
    stage?: string,
  ) => Promise<void>;
  readonly note: (words: string) => void;
}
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
      `clock-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      made,
      hireRelease(made),
      async (world) => {
        const desk = clockedOf(
          world,
          new ConfigDriver(world, made, checkConfig(made), true),
        );
        await work({
          ...{ ...desk, design: made },
          note: (words) => t.diagnostic(words),
          somebody: (label) =>
            world.people.get(`somebody with the role “${label}”`)!,
          tries: async (what, type, does, id, given, code, who, stage) => {
            const said = await desk.press(type, does, id, given, who);
            const act = operation(`${type}_${does}`);
            many += 1;
            t.diagnostic(`${type} ${does}, ${what}: ${said.slice(0, 160)}`);
            if (code === null ? said !== 'succeeded' : !said.includes(code))
              no.push(`${act}, ${what}: ${said}`);
            else if (stage !== undefined) {
              if (acts.get(act)!.from?.includes(stage) !== false)
                no.push(`${act}, ${what}: it should go from ${stage}`);
            } else if (
              code !== null &&
              !acts.get(act)!.needs.some(({ refusal }) => refusal === code)
            )
              no.push(`${act}, ${what}: ${code} is stated by nobody`);
          },
        });
      },
    );
    t.diagnostic(`${String(many)} presses`);
    assert.deepEqual(no, []);
  });
const [IN, OUT, RIGHT] = ['clock_in', 'clock_out', 'correct_time'] as const;
const without = (given: Values, key: string): Values =>
  Object.fromEntries(Object.entries(given).filter(([one]) => one !== key));

at(
  'time on a shift',
  () => bookingDesign([...shifts(), role('reader', 'Reader', ['shift_read'])]),
  async ({
    make,
    press,
    tries,
    link,
    mine,
    now,
    noCalendar,
    somebody,
    closeBooks,
  }) => {
    const [shift, other] = [await make('shift'), await make('shift')];
    await now('2026-09-01T15:00:00Z');
    await tries(
      'nobody linked it',
      'shift',
      IN,
      shift,
      undefined,
      'worker.notLinked',
    );
    const worker = await link();
    await tries('all there', 'shift', IN, shift, undefined, null);
    await tries(
      'it runs here',
      'shift',
      IN,
      shift,
      undefined,
      'timeClock.alreadyHere',
      undefined,
    );
    await tries(
      'it runs elsewhere',
      'shift',
      IN,
      other,
      undefined,
      'timeClock.alreadyClockedIn',
    );
    const pinned = await mine(shift);
    for (const key of ['entryId', 'entryRevision'])
      await tries(
        `no ${key}`,
        'shift',
        OUT,
        shift,
        without(pinned, key),
        'timeClock.inputRefused',
      );
    await tries(
      'a long note',
      'shift',
      OUT,
      shift,
      { ...pinned, note: 'x'.repeat(201) },
      'timeClock.inputRefused',
    );
    const putter = somebody('Putter');
    await tries(
      'of somebody else',
      'shift',
      OUT,
      shift,
      pinned,
      'timeClock.notYourEntry',
      putter,
    );
    await now('2026-09-01T17:00:00Z');
    await tries('all there', 'shift', OUT, shift, pinned, null);
    // A right, and no need of the act: the check asks it of the people.
    assert.match(
      await press('shift', IN, shift, undefined, somebody('Reader')),
      /POLICY_DENIED/u,
    );

    // Put right, by somebody who is named for it.
    const add = {
      ...{ act: 'add', workerRecordId: worker, reason: 'Forgotten' },
      ...{ startedAt: '2026-09-01T12:00', endedAt: '2026-09-01T13:00' },
    };
    const on = (
      what: string,
      given: Values,
      code: string | null,
      who = putter,
    ) => tries(what, 'shift', RIGHT, shift, given, code, who);
    await on('no act', without(add, 'act'), 'timeClock.inputRefused');
    await on(
      'nobody named',
      without(add, 'workerRecordId'),
      'timeClock.inputRefused',
    );
    await on(
      'no start',
      without(add, 'startedAt'),
      'timeClock.statedTimeInvalid',
    );
    await on('no end', without(add, 'endedAt'), 'timeClock.statedTimeInvalid');
    await on('no reason', without(add, 'reason'), 'timeClock.reasonRequired');
    await on(
      'the end first',
      { ...add, endedAt: '2026-09-01T11:00' },
      'timeClock.statedTimeBackwards',
    );
    await on(
      'to come',
      { ...add, endedAt: '2026-09-02T11:00' },
      'timeClock.statedTimeAhead',
    );
    await on(
      'over other hours',
      { ...add, startedAt: '2026-09-01T08:00', endedAt: '2026-09-01T10:00' },
      'timeClock.overlapsOtherEntry',
    );
    await on(
      'no sign-in then',
      { ...add, startedAt: '2020-09-01T08:00', endedAt: '2020-09-01T09:00' },
      'worker.notLinkedAt',
    );
    await now('2026-09-01T23:00:00Z');
    await on('all there', add, null);
    await closeBooks('2026-09-01');
    await on(
      'a closed month',
      { ...add, startedAt: '2026-09-01T15:00', endedAt: '2026-09-01T16:00' },
      'timeClock.booksClosed',
    );
    await noCalendar();
    await tries(
      'no calendar',
      'shift',
      IN,
      shift,
      undefined,
      'timeClock.calendarUndeclared',
    );
    await on('no calendar', add, 'timeClock.calendarUndeclared');
  },
);

at(
  'time on an errand',
  () => bookingDesign(errands()),
  async ({ make, move, tries, link, mine, stageOf }) => {
    await link();
    const errand = await make('errand');
    const stop = await make(
      'errand_lines',
      { line_number: '1', street: 'High Street' },
      { parent: errand },
    );
    const clock = async (
      what: string,
      type: string,
      id: string,
      code: string | null,
      stage?: string,
    ) => tries(what, type, IN, id, undefined, code, undefined, stage);
    const done = async (type: string, id: string) =>
      tries('all there', type, OUT, id, await mine(id), null);
    await clock(
      'only asked',
      'errand',
      errand,
      'timeClock.stageNotAllowed',
      await stageOf('errand', errand),
    );
    await clock('all there', 'errand_lines', stop, null);
    await done('errand_lines', stop);
    await move('errand', 'begin', errand);
    const chore = await make('chore', {}, { errand });
    await clock('a chore is open', 'errand', errand, 'timeClock.workOpen');
    await clock('all there', 'chore', chore, null);
    await done('chore', chore);
    await move('chore', 'finish', chore);
    await clock('all there', 'errand', errand, null);
    await move('errand', 'put_off', errand);
    // It is stopped wherever the record stands.
    await done('errand', errand);
    await move('errand', 'begin', errand);
    await move('errand', 'call_off', errand);
    await clock(
      'called off',
      'errand',
      errand,
      'timeClock.stageNotAllowed',
      await stageOf('errand', errand),
    );
    await clock(
      'its errand is called off',
      'errand_lines',
      stop,
      'timeClock.recordOver',
    );
  },
);

at(
  'every way for a shift',
  () => bookingDesign(shifts()),
  async ({ design, make, press, mine, link, somebody, note, edit }) => {
    const worker = await link();
    const { types, ways } = checkConfig(conditionless(design), {
      companies: [{ name: 'north', setUp: [CALENDAR.id, LINKED_WORKER.id] }],
    });
    const own = ways.get(entity('shift')) ?? [];
    note(`${String(types.get(entity('shift')))}, ${String(own.length)} ways`);
    assert.ok(own.length >= 2);
    let hour = 0;
    for (const way of own) {
      let shift = '';
      for (const { act, by } of way) {
        if (act.makes) shift = await make('shift');
        else if (act.actId.endsWith('_update')) await edit('shift', shift);
        else {
          const does = act.actId.split('custom_shift_')[1]!;
          const at = (more: number) =>
            `2026-10-01T${String(hour + more).padStart(2, '0')}:00`;
          hour += 1;
          const given: Values | undefined =
            does === RIGHT
              ? {
                  ...{ act: 'add', workerRecordId: worker, reason: 'Left out' },
                  ...{ startedAt: at(0), endedAt: at(1) },
                }
              : does === OUT
                ? await mine(shift)
                : undefined;
          const who =
            by === 'the owner' ? undefined : somebody(/“(.+)”/u.exec(by)![1]!);
          assert.equal(
            await press('shift', does, shift, given, who),
            'succeeded',
            `${sayWay(way)}: ${act.label} by ${by}`,
          );
        }
      }
    }
  },
);

at(
  'what an hour of a person costs',
  () => bookingDesign(ratedShifts()),
  async ({ make, tries, link, somebody }) => {
    const [shift, worker] = [await make('shift'), await link()];
    const all = {
      ...{ workerRecordId: worker, effectiveFrom: '2026-09-01' },
      ...{ rate: '25.50', currency: 'CAD' },
    };
    const on = (what: string, given: Values, code: string | null) =>
      tries(what, 'shift', 'set_rate', shift, given, code, somebody('Payer'));
    for (const [key, code] of [
      ['workerRecordId', 'timeClock.rateRefused'],
      ['effectiveFrom', 'timeClock.rateDateRefused'],
      ['rate', 'timeClock.rateAmountRefused'],
      ['currency', 'timeClock.rateCurrencyUnknown'],
    ] as const)
      await on(`no ${key}`, without(all, key), code);
    await on(
      'below nothing',
      { ...all, rate: '-1' },
      'timeClock.rateAmountRefused',
    );
    await on(
      'no such money',
      { ...all, currency: 'XXX' },
      'timeClock.rateCurrencyUnknown',
    );
    await on('all there', all, null);
    await on('all there, once more', { ...all, rate: '26' }, null);
  },
);

at(
  'a whole day, and lines only while the errand goes on',
  () => bookingDesign(errands(true)),
  async ({ make, move, tries, link, mine }) => {
    await link();
    const errand = await make('errand');
    const stop = await make(
      'errand_lines',
      { line_number: '1', street: 'High Street' },
      { parent: errand },
    );
    const [day, other] = [await make('workday'), await make('workday')];
    const clock = (
      what: string,
      type: string,
      id: string,
      code: string | null,
    ) => tries(what, type, IN, id, undefined, code);
    await clock('all there', 'workday', day, null);
    await clock('another day', 'workday', other, 'timeClock.alreadyClockedIn');
    await clock(
      'its errand is only asked',
      'errand_lines',
      stop,
      'timeClock.stageNotAllowed',
    );
    await move('errand', 'begin', errand);
    // The day and the work run side by side.
    await clock('all there', 'errand_lines', stop, null);
    for (const [type, id] of [
      ['errand_lines', stop],
      ['workday', day],
    ] as const)
      await tries('all there', type, OUT, id, await mine(id), null);
  },
);

at(
  'a time that was clocked is put right',
  () => bookingDesign(shifts()),
  async ({ make, press, tries, link, mine, now, somebody }) => {
    const shift = await make('shift');
    await link();
    await now('2026-09-01T15:00:00Z');
    assert.equal(await press('shift', IN, shift), 'succeeded');
    const putter = somebody('Putter');
    const on = (what: string, given: Values, code: string | null) =>
      tries(what, 'shift', RIGHT, shift, given, code, putter);
    const running = await mine(shift);
    const gone = { act: 'remove', reason: 'Not here', ...running };
    await on('it still runs', gone, 'timeClock.stillRunning');
    await now('2026-09-01T17:00:00Z');
    assert.equal(await press('shift', OUT, shift, running), 'succeeded');
    const ended = { ...running, entryRevision: 2 };
    const right = { act: 'correct', reason: 'Began before', ...ended };
    await on(
      'the same again',
      { ...right, startedAt: '2026-09-01T09:00', endedAt: '2026-09-01T11:00' },
      'timeClock.nothingChanged',
    );
    await on(
      'all there',
      { ...right, startedAt: '2026-09-01T08:00', endedAt: '2026-09-01T11:00' },
      null,
    );
    await on('all there', { ...gone, ...ended, entryRevision: 3 }, null);
  },
);

at(
  'put away while its clock runs',
  () => bookingDesign(shifts()),
  async ({ make, press, putAway, link, mine, tries }) => {
    const shift = await make('shift');
    await link();
    assert.equal(await press('shift', IN, shift), 'succeeded');
    const running = await mine(shift);
    // As the program is today: nothing keeps it, and the clock runs on.
    assert.equal(await putAway('shift', shift), 'succeeded');
    const next = await make('shift');
    const taken = 'timeClock.alreadyClockedIn';
    await tries('one put away still runs', 'shift', IN, next, undefined, taken);
    await tries('put away', 'shift', OUT, shift, running, null);
    await tries('all there', 'shift', IN, next, undefined, null);
  },
);

// ------------------------------- the cure: what the reader and the list found

at(
  'a repair ends, and is called off',
  () => readerDesign('ending'),
  async ({ make, tries, link, mine, move }) => {
    await link();
    const STILL = 'MODULE_RECORD_STILL_HAS';
    const clock = async (does: string, type: string, id: string) =>
      tries(
        'all there',
        type,
        does,
        id,
        does === OUT ? await mine(id) : undefined,
        null,
      );
    for (const does of ['finish', 'call_off']) {
      const repair = await make('repair');
      const job = await make(
        'repair_lines',
        { line_number: '1', part: 'The wheel' },
        { parent: repair },
      );
      for (const [type, id] of [
        ['repair', repair],
        ['repair_lines', job],
      ] as const) {
        await clock(IN, type, id);
        await tries(
          `somebody is clocked in on the ${type}`,
          ...(['repair', `action_${does}`, repair, undefined, STILL] as const),
        );
        await clock(OUT, type, id);
      }
      await move('repair', does, repair);
    }
    // One that always leads on does not end, and is not stopped.
    const wash = await make('wash');
    await clock(IN, 'wash', wash);
    await move('wash', 'hang_up', wash);
    await clock(OUT, 'wash', wash);
  },
);

at(
  'a repair that is worked on only on the stand',
  () => readerDesign('onTheStand'),
  async ({ make, tries, link, mine, move }) => {
    await link();
    const repair = await make('repair');
    const IT = ['repair', IN, repair, undefined] as const;
    await tries(
      'as it is brought',
      ...IT,
      'timeClock.stageNotAllowed',
      undefined,
      id('state.custom_repair_brought'),
    );
    await move('repair', 'take_up', repair);
    await tries('all there', ...IT, null);
    await tries('all there', 'repair', OUT, repair, await mine(repair), null);
    await move('repair', 'take_down', repair);
  },
);
at(
  'a clock only at a stage that nothing leads to',
  () => readerDesign('nowhere'),
  async ({ make, tries, link }) => {
    await link();
    await tries(
      'as it is brought',
      ...(['repair', IN, await make('repair'), undefined] as const),
      ...(['timeClock.stageNotAllowed', undefined] as const),
      id('state.custom_repair_brought'),
    );
  },
);

at(
  'an hour that comes twice',
  () => bookingDesign(shifts()),
  async ({ make, tries, link, now, zone, somebody }) => {
    const [shift, worker] = [await make('shift'), await link()];
    await zone('America/New_York');
    await now('2027-12-01T15:00:00Z');
    await tries(
      'on the day the clocks go back',
      'shift',
      RIGHT,
      shift,
      {
        ...{ act: 'add', workerRecordId: worker, reason: 'Forgotten' },
        ...{ startedAt: '2027-11-07T01:30', endedAt: '2027-11-07T04:00' },
      },
      'timeClock.statedTimeTwice',
      somebody('Putter'),
    );
  },
);
