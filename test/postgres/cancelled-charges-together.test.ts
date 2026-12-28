// postgres-suite: postgres-841 (estimate 240 s)
/**
 * CANCELLED-CHARGES-1 on PostgreSQL, the bills made together: the action that
 * cancels a record prepares its last bill in the same yes, up to that moment;
 * a record that is cancelled takes its lines with it, and a line that is
 * cancelled alone stops alone. Beside them a price by calendar month.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  cancelledWorld,
  design,
  KILNS,
  LOANS,
  LOFTS,
  RACKS,
} from '../helpers/cancelled-charges.js';
import {
  databaseSize,
  DAY,
  HOUR,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const TYPES = [KILNS, LOFTS, RACKS];
const AGREED = '2026-05-04T10:00';
interface Place {
  readonly recordId: string;
}
const nine = (days: number) => days * DAY - HOUR;

test(
  'CANCELLED-CHARGES-1: the bill a cancelling prepares, a record with its lines, and months',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'cancelled-charges-together',
      [LOANS],
      false,
      async (w) => {
        const f = await cancelledWorld(w, TYPES);

        await t.test(
          'the stage prepares the bill: 1,200.00, 240.00 and 30.00, up to that moment and once',
          async () => {
            const on = await f.taken(KILNS, AGREED, 90);
            await on.elapsed(nine(30));
            // Read on its page before the yes: up to now, not only full periods.
            const asked = words(
              (
                await on.post({
                  operationId: `northstar.app:operation.${KILNS.local}_action_strike_off`,
                  recordId: on.recordId,
                  expectedRevision: String(
                    (await w.world.read(KILNS.local, on.recordId)).revision,
                  ),
                })
              ).html,
            );
            for (const amount of [/1,?200\.00/u, /240\.00/u, /30\.00/u])
              assert.match(asked, amount, asked.slice(-2500));
            await on.act('strike_off');
            const bill = { first_firing: [3000], kiln_rate: [120000, 24000] };
            assert.deepEqual(await f.stands(on), bill);
            await on.elapsed(90 * DAY);
            assert.deepEqual(await f.press(on), bill);
            // Taken up again: that bill is undone, and all of it is owed anew.
            await on.act('take_up_again');
            assert.match(
              words(await on.get()),
              /Already on an invoice, drafts included CAD 0\.00/u,
            );
            await on.elapsed(120 * DAY);
            assert.deepEqual(await f.press(on), {
              first_firing: [3000],
              kiln_rate: [120000, 24000],
            });
          },
        );

        await t.test('by month: 28 days of May and nine of June', async () => {
          const on = await f.taken(LOFTS, AGREED, 120);
          await on.elapsed(nine(37));
          await on.act('strike_off');
          await on.elapsed(110 * DAY);
          assert.deepEqual(await f.press(on), { loft_rent: [90323, 30000] });
        });

        await t.test(
          'a rack and its places: struck off, all of them stop, and it is said once',
          async () => {
            const places: Place[] = [];
            const rack = await f.taken(RACKS, AGREED, 90, async (id) => {
              for (const [from, to] of [
                [AGREED, '2026-05-08T10:00'],
                [AGREED, '2026-07-01T10:00'],
                // Its own days begin only after the rack was struck off.
                ['2026-06-01T10:00', '2026-07-01T10:00'],
              ] as const)
                places.push(await f.place(id, from, to));
              await f.placePrice(places[0]!.recordId, '100');
            });
            const [one, two, three] = places as [Place, Place, Place];
            await rack.elapsed(nine(12));
            await rack.act('strike_off');
            await rack.elapsed(80 * DAY);
            assert.equal(
              words(await rack.get()).split(
                'Cancelled on 16 May 2026, 09:00, and its charges stopped then: CAD 1,600.00 for the time before is still to bill.',
              ).length,
              2,
              words(await rack.get()).slice(-2500),
            );
            await f.press(rack);
            assert.deepEqual(await f.stands(one), { place_rate: [40000] });
            assert.deepEqual(await f.stands(two), { place_rate: [120000] });
            assert.deepEqual(await f.stands(three), {});
          },
        );
        await t.test(
          'a place moved to another rack brings its own days, and takes none of that rack',
          async () => {
            const open: string[] = [];
            const other: string[] = [];
            const two = '2026-08-01T10:00';
            const from = await f.rack(async (id) => {
              open.push((await f.place(id, AGREED, two)).recordId);
              open.push((await f.place(id, AGREED, two)).recordId);
            });
            const into = await f.rack(async (id) => {
              other.push((await f.place(id, AGREED, two)).recordId);
              other.push((await f.place(id, AGREED, two)).recordId);
            });
            await into.elapsed(0);
            await into.act('take');
            await into.elapsed(5 * DAY);
            await into.act('strike_off');
            await into.elapsed(15 * DAY);
            await into.act('start_over');
            await into.elapsed(20 * DAY);
            await f.movePlaces(from.recordId, [open[0]!], into.recordId);
            await into.elapsed(21 * DAY);
            await f.movePlaces(into.recordId, [other[0]!], from.recordId);
            // Both racks are struck off for good on day 30.
            await into.elapsed(30 * DAY);
            for (const rack of [from, into]) {
              await rack.act('take');
              await rack.act('strike_off');
            }
            await into.elapsed(100 * DAY);
            for (const rack of [from, into]) await f.press(rack);
            const of = async (recordId: string) =>
              (await f.stands({ recordId })).place_rate;
            // Thirty days, and twenty where ten were cancelled.
            assert.deepEqual(await of(open[0]!), [300000]);
            assert.deepEqual(await of(open[1]!), [300000]);
            assert.deepEqual(await of(other[0]!), [200000]);
            assert.deepEqual(await of(other[1]!), [200000]);
          },
        );
        t.diagnostic(await databaseSize(w.pool));
      },
      { onTestClock: true, more: design(TYPES) },
    );
  },
);
