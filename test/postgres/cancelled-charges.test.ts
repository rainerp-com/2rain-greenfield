// postgres-suite: postgres-840 (estimate 240 s)
/**
 * CANCELLED-CHARGES-1 on PostgreSQL: a price by time and an amount that repeats
 * stop at the moment the record is cancelled, on record types nobody of us has
 * heard of, billed as their own page does it. The days before stay owed;
 * opened again, the record is charged on from then.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  cancelledWorld,
  design,
  LOANS,
  MOORINGS,
  VAULTS,
} from '../helpers/cancelled-charges.js';
import {
  databaseSize,
  DAY,
  HOUR,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const TYPES = [MOORINGS, VAULTS];
/** 10:00 of the company's day. */
const AGREED = '2026-05-04T10:00';
/** 09:00 and 23:30 on the day so many days later. */
const nine = (days: number) => days * DAY - HOUR;
const late = (days: number) => days * DAY + 13.5 * HOUR;

test(
  'CANCELLED-CHARGES-1: what a cancelled record still charges',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'cancelled-charges',
      [LOANS],
      false,
      async (w) => {
        const f = await cancelledWorld(w, TYPES);

        await t.test(
          'two rules on one record, struck off at 09:00 and at 23:30: the days before, once, and no later one',
          async () => {
            for (const [at, days] of [
              [nine(12), 12],
              [late(12), 13],
            ] as const) {
              const on = await f.taken(MOORINGS, AGREED, 90);
              await on.elapsed(at);
              await on.act('strike_off');
              await on.elapsed(70 * DAY);
              const page = words(await on.get());
              assert.ok(
                page.includes(
                  `Cancelled on 16 May 2026, ${days === 12 ? '09:00' : '23:30'}, and its charges stopped then: CAD ${days === 12 ? '1,300.00' : '1,400.00'} for the time before is still to bill.`,
                ),
                page.slice(-2500),
              );
              const billed = {
                mooring_rate: [days * 10000],
                upkeep: [5000, 5000],
              };
              assert.deepEqual(await f.press(on), billed);
              await on.elapsed(200 * DAY);
              assert.deepEqual(await f.press(on), billed, 'it goes on');
              assert.match(
                words(await on.get()),
                /its charges stopped then: nothing for the time before is left to bill\./u,
              );
            }
          },
        );

        await t.test(
          'struck off before the first day: nothing, also no fee',
          async () => {
            for (const type of TYPES) {
              const on = await f.taken(type, AGREED, 90);
              await on.elapsed(-2 * DAY);
              await on.act('strike_off');
              await on.elapsed(60 * DAY);
              assert.deepEqual(await f.press(on), {}, type.label);
              assert.match(
                words(await on.get()),
                /Cancelled on 2 May 2026, 10:00, before its time began: nothing is charged for it\./u,
              );
            }
          },
        );

        await t.test(
          'billed 28 days ahead, then struck off: that bill stands, no other comes',
          async () => {
            const on = await f.taken(VAULTS, AGREED, 90);
            await on.elapsed(HOUR);
            const first = { vault_rate: [100000] };
            assert.deepEqual(await f.press(on), first);
            await on.elapsed(5 * DAY);
            await on.act('strike_off');
            await on.elapsed(60 * DAY);
            // Its draft is made anew for the record as it is now: the same.
            assert.deepEqual(await f.press(on), first);
            const page = words(await on.get());
            assert.match(
              page,
              /nothing for the time before is left to bill\./u,
            );
            assert.doesNotMatch(page, /billed too much|credit/iu);
            await on.issue();
            await on.elapsed(90 * DAY);
            assert.deepEqual(await f.press(on), first);
          },
        );

        await t.test(
          'taken up again: on from that moment, never for the time between',
          async () => {
            const on = await f.taken(MOORINGS, AGREED, 90);
            await on.elapsed(5 * DAY);
            await on.act('strike_off');
            await on.elapsed(6 * DAY);
            assert.deepEqual(await f.press(on), {
              mooring_rate: [50000],
              upkeep: [5000],
            });
            await on.issue();
            await on.elapsed(22 * DAY);
            await on.act('take_up_again');
            await on.elapsed(28 * DAY);
            // Six days more; the second ten days lay wholly in between.
            assert.deepEqual(await f.press(on), {
              mooring_rate: [50000, 60000],
              upkeep: [5000],
            });
            assert.ok(
              words(await on.get()).includes(
                'Not charged from 9 May 2026, 10:00 to 26 May 2026, 10:00, while it was cancelled.',
              ),
            );
            await on.elapsed(30 * DAY);
            assert.deepEqual(await f.press(on), {
              mooring_rate: [50000, 60000],
              upkeep: [5000, 5000],
            });
            // An issued bill stands: it is not struck off before that is void,
            // and then the days until now are billed once more, and no other.
            await assert.rejects(on.act('strike_off'), /void it first/u);
            await on.voidInvoice((await f.standing(on))[0]!.invoice);
            await on.act('strike_off');
            await on.elapsed(90 * DAY);
            const all = await f.press(on);
            assert.equal(
              all.mooring_rate!.reduce((sum, cents) => sum + cents, 0),
              // Five days, six and two.
              130000,
            );
            assert.deepEqual(all.upkeep, [5000, 5000]);
          },
        );

        await t.test('two presses at one moment: once', async () => {
          const on = await f.taken(MOORINGS, AGREED, 90);
          await on.elapsed(5 * DAY);
          await on.act('strike_off');
          await on.elapsed(40 * DAY);
          const both = [await on.prepare(), await on.prepare()];
          await Promise.all(both.map(({ press }) => press()));
          assert.deepEqual(await f.stands(on), {
            mooring_rate: [50000],
            upkeep: [5000],
          });
        });

        await t.test(
          'a bill seen before the striking off is not made after it',
          async () => {
            const on = await f.taken(MOORINGS, AGREED, 90);
            await on.elapsed(28 * DAY);
            const seen = await on.prepare();
            await on.act('strike_off');
            assert.doesNotMatch(await seen.press(), /Generate charges: done/u);
            assert.deepEqual(await f.stands(on), {});
            assert.deepEqual(await f.press(on), {
              mooring_rate: [280000],
              upkeep: [5000, 5000, 5000],
            });
          },
        );
        t.diagnostic(await databaseSize(w.pool));
      },
      { onTestClock: true, more: design(TYPES) },
    );
  },
);
