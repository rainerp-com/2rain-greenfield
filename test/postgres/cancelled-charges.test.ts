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
  CRYPTS,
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

const TYPES = [MOORINGS, VAULTS, CRYPTS];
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
          'in advance, struck off on day 5 with nothing issued: 500.00, the whole period only where the plan says so',
          async () => {
            for (const [type, rate, owed, said] of [
              [
                VAULTS,
                'vault_rate',
                50000,
                'Cancelled on 9 May 2026, 10:00, and its charges stopped then: CAD 500.00 for the time before is still to bill.',
              ],
              [
                CRYPTS,
                'crypt_rate',
                100000,
                'Cancelled on 9 May 2026, 10:00; it is charged until 1 June 2026, 10:00, by its price rule or by a bill that stands: CAD 1,000.00 is still to bill.',
              ],
            ] as const) {
              const on = await f.taken(type, AGREED, 90);
              await on.elapsed(5 * DAY);
              await on.act('strike_off');
              await on.elapsed(60 * DAY);
              const page = words(await on.get());
              assert.ok(page.includes(said), page.slice(-2500));
              assert.deepEqual(await f.press(on), { [rate]: [owed] });
              await on.issue();
              await on.elapsed(80 * DAY);
              assert.deepEqual(await f.press(on), { [rate]: [owed] });
            }
          },
        );

        await t.test(
          'a draft made before the striking off is not issued, and made anew for five days',
          async () => {
            const on = await f.taken(VAULTS, AGREED, 90);
            await on.elapsed(HOUR);
            assert.deepEqual(await f.press(on), { vault_rate: [100000] });
            await on.elapsed(5 * DAY);
            await on.act('strike_off');
            await assert.rejects(on.issue(), /openItem\.lineSourceChanged/u);
            assert.deepEqual(await f.press(on), { vault_rate: [50000] });
            await on.issue();
          },
        );

        await t.test(
          'struck off and then filed: it stays so; fetched back it counts from then, and is told before',
          async () => {
            const on = await f.taken(MOORINGS, AGREED, 90);
            await on.elapsed(5 * DAY);
            await on.act('strike_off');
            await on.elapsed(8 * DAY);
            await on.act('file');
            await on.elapsed(40 * DAY);
            assert.deepEqual(await f.press(on), {
              mooring_rate: [50000],
              upkeep: [5000],
            });
            assert.match(
              await f.asked(MOORINGS, on, 'fetch_back'),
              /Its price rules charge again from this moment, never for the time since 9 May 2026, 10:00, when it was cancelled\./u,
            );
            await on.act('fetch_back');
            await on.elapsed(56 * DAY);
            const all = await f.press(on);
            // Five days, and sixteen since day 40.
            assert.equal(
              all.mooring_rate!.reduce((sum, cents) => sum + cents, 0),
              210000,
            );
          },
        );

        await t.test(
          'a draft of days after the striking off, from before this rule: made anew, and issued as it stands where nobody presses',
          async () => {
            const drafted = async () => {
              const on = await f.taken(MOORINGS, AGREED, 90);
              await on.elapsed(28 * DAY);
              await on.act('strike_off');
              assert.deepEqual((await f.press(on)).mooring_rate, [280000]);
              // As the program before made it: it was struck off on day 5.
              await f.changedEarlier(on.recordId, 23 * DAY);
              return on;
            };
            const on = await drafted();
            assert.deepEqual(await f.press(on), {
              mooring_rate: [50000],
              upkeep: [5000],
            });
            const other = await drafted();
            await other.issue();
            assert.deepEqual((await f.stands(other)).mooring_rate, [280000]);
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
