/**
 * CHECK-JOIN-2: a record with stages of its own that books, or is clocked on, or
 * both, and one that books two things. Every way that the check gives for it goes,
 * press by press, through all its rows; and a way that a row shuts does not. By
 * hand: `node --import tsx --test test/postgres/config-both-rows.proof.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { rows } from '../../packages/canonical-model/src/record-fact.js';
import { hireRelease, type Row } from '../helpers/company-rule-fixture.js';
import {
  beaconVoyage,
  bookingDesign,
  books,
  clocksOn,
  errands,
  lampWatch,
} from '../helpers/config-booking.js';
import { readerDesign } from '../helpers/config-booking-reader.js';
import {
  fromNow,
  hours,
  hoursUntil,
  watchesOf,
  type Values,
} from '../helpers/config-booking-world.js';
import { clockedOf } from '../helpers/config-clock-world.js';
import { entity, type } from '../helpers/config-made-up.js';
import { ALL_SET_UP } from '../helpers/config-rows.js';
import { pressWay, sayWay } from '../helpers/config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type Run,
} from '../helpers/config-world.js';

const DESIGNS: Readonly<Record<string, readonly [() => Row, string[]]>> = {
  'stages and a booking, held only in some': [
    () => bookingDesign(beaconVoyage()),
    ['voyage', 'beacon'],
  ],
  'the same, and it is given back before it leaves them': [
    () => bookingDesign(beaconVoyage({ release: true })),
    ['voyage', 'beacon'],
  ],
  'stages, a booking, and other hours': [
    () => readerDesign('rental'),
    ['rental', 'tool'],
  ],
  'two things for one record': [
    () =>
      bookingDesign([
        ...[...lampWatch(), type('Whistle')],
        books('watch', 'whistle'),
      ]),
    ['watch'],
  ],
  'a booking and a clock': [
    () =>
      bookingDesign([
        ...[type('Lamp'), type('Watch'), books('watch', 'lamp')],
        clocksOn('watch'),
      ]),
    ['watch'],
  ],
  'stages and clocks, on lines too': [
    () => bookingDesign(errands()),
    ['errand', 'errand_lines', 'workday', 'chore'],
  ],
  'a clock only in one stage': [() => readerDesign('onTheStand'), ['repair']],
  'records that end with somebody clocked in, or a thing out': [
    () => readerDesign('ending'),
    ['repair', 'repair_lines', 'wash', 'polish', 'party', 'party_lines'],
  ],
};

for (const [name, [made, types]] of Object.entries(DESIGNS))
  test(name, { timeout: 500_000 }, async (t) => {
    const design = made();
    const report = checkConfig(design, ALL_SET_UP);
    const all = types.flatMap((one) => {
      assert.equal(report.types.get(entity(one)), 'holds', one);
      return report.ways.get(entity(one)) ?? [];
    });
    const engines = new Map(
      rows(design, 'operations').map((op) => [String(op.operationId), op]),
    );
    const no: string[] = [];
    let steps = 0;
    await withConfigWorld(
      `both-${String(Object.keys(DESIGNS).indexOf(name))}`,
      design,
      hireRelease(design),
      async (at) => {
        const driver = new ConfigDriver(at, design, report, true);
        const { press, pin, make, later } = watchesOf(at, driver);
        // A thing with working hours is booked inside them, and handed over then.
        const opens = rows(design, 'operations').some(
          ({ booking }) =>
            ((booking as Row | undefined)?.resourcePlan as Row | undefined)
              ?.calendar !== undefined,
        );
        const clocked = clockedOf(at, driver);
        const clocks = rows(design, 'operations').some((op) => op.timeClock);
        const worker = clocks ? await clocked.link() : '';
        let hour = 0;
        /** What the button of a booking or of a clock gives by itself, and what
         * whoever presses it types. */
        const beside = async (
          { act, entityId }: (typeof all)[number][number],
          recordId: string,
          who: Run,
        ): Promise<string | undefined> => {
          const op = engines.get(act.actId);
          const local = entityId.split('custom_')[1]!;
          const does = act.actId.split(`custom_${local}_`)[1]!;
          const clock = op?.timeClock as Row | undefined;
          if (clock) {
            const at = (more: number) =>
              `2026-10-01T${String(hour + more).padStart(2, '0')}:00`;
            const given: Values | undefined =
              clock.operation === 'clockOut'
                ? await clocked.mine(recordId)
                : clock.operation === 'correct'
                  ? {
                      ...{ act: 'add', workerRecordId: worker, reason: 'So' },
                      ...{ startedAt: at(0), endedAt: at(1) },
                    }
                  : undefined;
            if (clock.operation === 'correct') hour += 1;
            return clocked.press(local, does, recordId, given, who);
          }
          const booking = op?.booking as Row | undefined;
          if (!booking) return undefined;
          const thing = String(booking.resourceEntity).split('custom_')[1]!;
          const pinned = () =>
            pin(recordId, local, String(booking.slotId).split(`${local}_`)[1]!);
          // What has to match is typed alike on both.
          const like = async (): Promise<Values> => {
            const rule = booking.resourceEligibility as Row | undefined;
            if (!rule) return {};
            const { values } = await at.world.read(`custom_${local}`, recordId);
            return {
              [String(rule.fieldId).split(`${thing}_`)[1]!]:
                values[(rule.workFields as string[])[0]!]!,
            };
          };
          const given: Values =
            booking.operation === 'hold'
              ? {
                  ...{ resourceId: await make(thing, await like()) },
                  ...{ quantity: '1', interval: opens ? hours(5) : fromNow() },
                }
              : {
                  ...(await pinned()),
                  ...(booking.operation === 'changeInterval'
                    ? {
                        interval: opens
                          ? hours(5, '10:00', '13:00')
                          : fromNow(4),
                      }
                    : {}),
                };
          if (opens && booking.operation === 'start')
            await later(hoursUntil(5));
          return press(local, does, recordId, given, who);
        };
        for (const way of all) {
          steps += way.length;
          if (opens) await later(0);
          const said = await pressWay(at, driver, way, beside);
          // A person has one clock: the next way begins with none that runs.
          if (clocks)
            for (const { act, record } of way.slice(-1))
              if (act.beside?.some(({ to }) => to?.endsWith(' runs')))
                await stop(at, record);
          if (said) no.push(`${sayWay(way)}\n    ${said}`);
        }
        async function stop(world: typeof at, record: string) {
          const { rows: open } = await world.pool.query<{
            entryId: string;
            r: number;
            recordId: string;
            type: string;
          }>(
            `SELECT entry_id::text AS "entryId", revision AS r, record_id::text AS "recordId", entity_id AS type
               FROM platform.time_entry_heads WHERE state = 'open'`,
          );
          for (const { entryId, r, recordId, type: of } of open)
            assert.equal(
              await clocked.press(
                of.split('custom_')[1]!,
                'clock_out',
                recordId,
                { entryId, entryRevision: r },
              ),
              'succeeded',
              record,
            );
        }
        t.diagnostic(
          `${String(all.length)} ways, ${String(steps)} steps, ${String(no.length)} refused`,
        );
      },
    );
    assert.deepEqual(no, []);
  });
