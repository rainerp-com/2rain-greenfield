/**
 * PICK-1 on PostgreSQL: a booking is made in every way that a company can choose,
 * on the page where people press it and behind it: from the boxes that are shown
 * alone, and never with one of them left out. Watches and lamps are made up.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import pg from 'pg';

import { withAgentWorlds } from '../agent/agent-world.js';
import { everyWay, LENGTH, ownerOf, WAYS } from './booking-making-designs.js';
import {
  at,
  bookedOf,
  boxesIn,
  desk,
  rawHold,
} from './booking-making-world.js';
import { hireRelease } from './company-rule-fixture.js';

const HOUR = 3_600_000;
/** Every way, by name and by kind; `one`: of a kind it is always one. */
export const everyWayPressed = (t: TestContext, one: boolean) =>
  withAgentWorlds('booking-making', async (worlds) => {
    const world = await worlds.fresh(
      'booking-making',
      hireRelease(everyWay(one)),
    );
    const pool = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      const make = await world.create('custom_make', { name: 'Small' });
      const lamps: string[] = [];
      for (const name of ['L-1', 'L-2', 'L-3']) {
        const lamp = await world.create('custom_lamp', { name });
        lamps.push(lamp.recordId);
        await world.invoke(`custom_${ownerOf(0)}_lamp_kind_add`, {
          recordId: make.recordId,
          expectedRevision: (await world.read('custom_make', make.recordId))
            .revision,
          arguments: { resourceId: lamp.recordId, reason: 'Ours', asNow: true },
        } as never);
      }
      for (const [n, way] of WAYS.entries())
        for (const kind of one ? [true] : [false, true]) {
          const owner = ownerOf(n);
          const name = `${kind ? 'some of a kind' : 'by its name'}: ${JSON.stringify({ ...way, ...(one && { amount: 'one' }) })}`;
          await t.test(name, async () => {
            const box = (rest: string) =>
              `custom_${owner}_lamp_${kind ? 'kind_' : 'hold_'}${rest}`;
            const which = box(kind ? 'which' : 'resource');
            const shown: Record<string, string> = {
              ...(!way.begins && { [`${box('when')}:start`]: at('09:00') }),
              ...(!way.length && {
                [`${box('when')}:end`]: way.begins
                  ? new Date(Date.now() + 4 * HOUR).toISOString().slice(0, 16)
                  : at('12:00'),
              }),
              [which]: kind ? make.recordId : lamps[0]!,
              ...(kind && !one && { [box('count')]: '2' }),
            };
            const d = await desk(world, owner);
            // Only the boxes of this way are there.
            assert.deepEqual(
              boxesIn(await d.open(kind)).sort(),
              Object.keys(shown).sort(),
            );
            for (const left of Object.keys(shown)) {
              const { [left]: _left, ...rest } = shown;
              void _left;
              const review = await d.review(kind, rest);
              assert.equal(review.yes, undefined, `${left} is not asked for`);
              assert.match(
                review.html,
                /field-error|data-task-input-error/u,
                left,
              );
            }
            assert.deepEqual(await bookedOf(pool, d.recordId), []);
            const review = await d.review(kind, shown);
            assert.ok(review.yes, review.html);
            const from = Date.now();
            const said = await review.yes();
            assert.match(said, /: done/u, said.slice(0, 3000));
            const [booked, ...more] = await bookedOf(pool, d.recordId);
            assert.deepEqual(more, []);
            assert.equal(booked!.state, way.firm ? 'confirmed' : 'hold');
            assert.equal(Number(booked!.quantity), kind && !one ? 2 : 1);
            if (way.begins) {
              assert.ok(booked!.start.getTime() >= from - 1000);
              assert.ok(booked!.start.getTime() <= Date.now() + 1000);
            }
            if (way.length || !way.begins)
              assert.equal(
                booked!.end.getTime() - booked!.start.getTime(),
                LENGTH.count * HOUR,
              );
            await cancel(d, kind, booked!);

            // The same behind the page: what is shown is enough, each of it is
            // needed, and what is not asked is refused.
            const interval = {
              ...(!way.begins && { start: at('09:00') }),
              ...(!way.length && { end: shown[`${box('when')}:end`]! }),
              ...(n % 4 === 0 && { kind: 'time' }),
            };
            const args = {
              resourceId: kind ? make.recordId : lamps[0]!,
              ...((kind && !one) || n % 4 === 0
                ? { quantity: kind && !one ? '2' : '1' }
                : {}),
              ...(Object.keys(interval).length && { interval }),
            };
            // The gateway must complete the omitted count itself. This
            // remains independent of the database refusing a count of two.
            // Keep the explicit one path below too, for older direct callers.
            if (kind && one) {
              const fill = await desk(world, owner);
              const { quantity: _quantity, ...withoutCount } = args;
              void _quantity;
              const filled = await fill.press(kind, withoutCount);
              assert.equal(
                filled.code,
                null,
                'PICK-1 gateway did not fill the omitted count',
              );
              const booked = await bookedOf(pool, fill.recordId);
              assert.equal(booked.length, 1);
              assert.equal(Number(booked[0]!.quantity), 1);
              await cancel(fill, kind, booked[0]!);
            }
            const other = await desk(world, owner);
            const refused = async (given: object, code: RegExp) =>
              assert.match(
                String(
                  (await other.press(kind, JSON.parse(JSON.stringify(given))))
                    .code,
                ),
                code,
                JSON.stringify(given),
              );
            const { resourceId: _which, ...nothing } = args;
            void _which;
            await refused(nothing, /booking\.endpointUnavailable/u);
            if (args.quantity === '2')
              await refused(
                { ...args, quantity: undefined },
                /booking\.invalidQuantity/u,
              );
            for (const part of ['start', 'end'] as const)
              if (part in interval)
                await refused(
                  { ...args, interval: { ...interval, [part]: undefined } },
                  /booking\.invalidCalendar/u,
                );
              else
                await refused(
                  { ...args, interval: { ...interval, [part]: at('10:00') } },
                  /booking\.notAskedHere/u,
                );
            if (one)
              await refused(
                { ...args, quantity: '2' },
                /booking\.notAskedHere/u,
              );
            // The raw writer must not change the number that the company chose.
            if (kind && n === 0 && one) {
              await assert.rejects(
                rawHold(
                  pool,
                  world,
                  owner,
                  other.recordId,
                  make.recordId,
                  true,
                  { kind: 'time', start: at('09:00'), end: at('12:00') },
                  '2',
                ),
                /booking\.notAskedHere/u,
                'PICK-1 SQL Hold ignored its one-only choice',
              );
            }
            assert.deepEqual(await bookedOf(pool, other.recordId), []);
            // The same press twice is one booking, also where it begins now.
            const key = randomUUID();
            const first = await other.press(kind, args, key);
            assert.equal(first.code, null);
            await new Promise((ready) => setTimeout(ready, 20));
            assert.deepEqual(await other.press(kind, args, key), first);
            const rows = await bookedOf(pool, other.recordId);
            assert.equal(rows.length, 1);
            await cancel(other, kind, rows[0]!);
          });
        }

      await t.test(
        'what is filled in makes the row that typing it makes',
        async () => {
          const row = async (owner: string, interval: object) => {
            const d = await desk(world, owner);
            const said = await d.press(false, {
              resourceId: lamps[0]!,
              quantity: '1',
              interval,
            });
            assert.equal(
              said.code,
              null,
              'PICK-1 gateway did not fill the chosen length',
            );
            const [booked] = await bookedOf(pool, d.recordId);
            await cancel(d, false, booked!);
            // Its names are its own; the word of the role is kept with it.
            const { makes: _makes, ...binding } = booked!.whole
              .binding as Record<string, unknown>;
            void _makes;
            return JSON.parse(
              JSON.stringify({
                ...Object.fromEntries(
                  Object.entries(booked!.whole).filter(
                    ([key]) => !OWN.has(key) && !/hash|digest|_at$/u.test(key),
                  ),
                ),
                binding,
              })
                .replaceAll(/watch\d/gu, 'watch')
                .replaceAll(/revision\.[a-z]+_[0-9a-f]+/gu, 'revision'),
            ) as unknown;
          };
          const typed = await row(ownerOf(0), {
            kind: 'time',
            start: at('09:00'),
            end: at('12:00'),
          });
          const made = await row(ownerOf(2), { start: at('09:00') });
          assert.deepEqual(made, typed);
        },
      );
    } finally {
      await pool.end();
      await world.close();
    }
  });

/** What is of each booking alone: its names, its role, and how it was entered. */
const OWN = new Set([
  'booking_id',
  'owner_key',
  'slot_id',
  'slot_revision',
  'entered_interval',
  'operation_id',
  'deadline',
  'recorded_at',
]);

async function cancel(
  d: Awaited<ReturnType<typeof desk>>,
  kind: boolean,
  { bookingId, revision }: { bookingId: string; revision: number },
) {
  const said = await d.press(
    kind,
    { bookingId, bookingRevision: revision, reason: null },
    randomUUID(),
    'cancel',
  );
  assert.equal(said.code, null);
}
