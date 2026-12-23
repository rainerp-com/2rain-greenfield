// postgres-suite: postgres-302 (estimate 260 s)
/**
 * PRICE-KIND-1 on PostgreSQL: a rule whose prices go by the booked one and its
 * kind. The two sets of the brief, typed on the record's own page, billed for
 * the time between hand-over and return; which price wins; what an exchange, a
 * changed kind and a price agreed late do. Every figure is exact; each
 * assertion message names the silent harm it stands against.
 *
 * Hires and pumps are a test case only (rule 17); price-kind-work.test.ts has
 * the second trade, price-kind-once.test.ts two people and two companies.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  cents,
  confirm,
  enter,
  LARGE,
  MIXERS,
  moveKind,
  named,
  percentOff,
  publish,
  PUMPS,
  SMALL,
} from '../helpers/price-kind.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const FROM = 'counted from the hand-over on 4 May, 09:00';

test(
  'PRICE-KIND-1: each kind has its own prices, one left out is never charged, and the closest price wins',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires('price-kind', [PUMPS, MIXERS], false, async (world) => {
      const { hire, pool } = world;
      const small = await named(world, 'kinds', 'Small pumps');
      const large = await named(world, 'kinds', 'Large pumps');
      const bare = await named(world, 'kinds', 'Hoses');
      const at = async (kind: string, days: number, party?: string) => {
        const on = await hire(PUMPS, '2026-05-04T09:00', days, party);
        on.next.kind = kind;
        return on;
      };

      await t.test(
        'the prices of a kind are typed on a record that has it; an empty one is left out, and all empty is refused',
        async () => {
          const one = await at(small, 3);
          await one.book();
          assert.match(
            await publish(one, 'group', SMALL),
            /Price for Small pumps/u,
          );
          const two = await at(large, 3);
          await two.book();
          const none = await enter(two, 'group', ['', '', '']);
          assert.equal(none.status, 422);
          assert.match(words(none.html), /Enter at least one of these prices/u);
          const said = await publish(two, 'group', LARGE);
          assert.match(said, /no price per day, CAD 600\.00 per week/u);
          assert.match(
            said,
            /It has no daily price, so at least one week is charged\./u,
          );
          const base = await publish(one, null, ['70.00', '300.00', '800.00']);
          assert.match(base, /Publish CAD 70\.00 per day/u);
        },
      );

      for (const [name, kind, length, expected, reason] of [
        [
          'a large one for 3 days costs one week',
          large,
          3 * DAY,
          '60000',
          `3 days, ${FROM}: weekly rate 600.00. Price for Large pumps; it has no daily price, so at least one week is charged.`,
        ],
        [
          'a large one for 7 days and an hour costs two weeks',
          large,
          7 * DAY + HOUR,
          '120000',
          null,
        ],
        ['a large one for 30 days', large, 30 * DAY, '210000', null],
        [
          'a small one for 3 days',
          small,
          3 * DAY,
          '27000',
          `3 days, ${FROM}: 3 x daily rate 90.00. Price for Small pumps.`,
        ],
        ['a small one for 15 days', small, 15 * DAY, '75000', null],
        ['a small one for 16 days', small, 16 * DAY, '84000', null],
      ] as const)
        await t.test(name, async () => {
          const on = await at(kind, 40);
          await on.out(length);
          const shown = await on.generate();
          assert.deepEqual(await cents(on), [expected], `${name}: ${shown}`);
          if (reason) {
            assert.ok(shown.includes(reason), shown.slice(-900));
            assert.deepEqual(await on.reasons(), [reason]);
          }
        });

      await t.test(
        'a kind without a price: the price for everyone is charged, and the page and the review say so',
        async () => {
          const on = await at(bare, 3);
          await on.out(3 * DAY);
          const why =
            /there is no price for Hoses, so the price for everyone is used/u;
          assert.match(words(await on.get(true)), why);
          assert.match(await on.generate(), why);
          assert.deepEqual(await cents(on), ['21000']);
          assert.deepEqual(await on.reasons(), [
            `3 days, ${FROM}: 3 x daily rate 70.00. List price.`,
          ]);
        },
      );

      await t.test(
        'the closest price wins: the customer’s for the one, for its kind, their list, the one, its kind',
        async () => {
          const party = await world.customer('Own prices');
          const first = await at(small, 3, party);
          const unit = await first.unit(small, 'Pump 7');
          let start = 4;
          const charged = async (
            expected: string,
            source: string,
            price?: () => (on: typeof first) => Promise<unknown>,
          ) => {
            const on = await hire(
              PUMPS,
              `2026-05-${String(start).padStart(2, '0')}T09:00`,
              3,
              party,
            );
            start += 5;
            on.next.unit = unit;
            on.next.booking = await on.book();
            await price?.()(on);
            await on.out(3 * DAY);
            const shown = await on.generate();
            assert.deepEqual(await cents(on), [expected], source);
            assert.ok(
              shown.includes(source),
              `${source}: ${shown.slice(-700)}`,
            );
          };
          const day =
            (kind: string, amount: string, more: Record<string, string> = {}) =>
            () =>
            (on: typeof first) =>
              publish(on, kind, [amount, '', ''], more);
          await charged('27000', 'Price for Small pumps');
          await charged('30000', 'Price for Pump 7', day('item', '100'));
          await charged('18000', 'Price list GOLD', () => async (on) => {
            await publish(on, 'list', ['60', '', ''], { priceList: 'gold' });
            await confirm(
              on,
              await on.post({
                ...controls(await on.get(true), 'value="assign"'),
                priceList: 'gold',
                priceFrom: '2026-01-01',
              }),
            );
          });
          await charged(
            '16500',
            'Price list GOLD for Small pumps',
            day('listGroup', '55', { priceList: 'gold' }),
          );
          await charged(
            '24000',
            'Price of Own prices for Small pumps',
            day('customerGroup', '80'),
          );
          await charged(
            '15000',
            'Price of Own prices for Pump 7',
            day('customerItem', '50'),
          );
          const other = await at(small, 3);
          await other.out(3 * DAY);
          await other.generate();
          assert.deepEqual(
            await cents(other),
            ['27000'],
            'another customer or unit was charged these prices',
          );
        },
      );

      await t.test(
        'a price or a percentage agreed on one record is that record’s alone, and is taken back',
        async () => {
          const on = await at(small, 16);
          on.next.booking = await on.book();
          assert.match(
            await confirm(on, await percentOff(on, '10')),
            /Publish 10% off, which is CAD 81\.00 per day, CAD 297\.00 per week, CAD 756\.00 per 4 weeks/u,
          );
          await on.out(16 * DAY);
          const billed = await on.generate();
          assert.deepEqual(await cents(on), ['75600'], 'ten per cent off');
          assert.match(billed, /10% off, agreed for this record/u);
          const [line] = await on.reasons();
          assert.match(String(line), /Agreed price\.$/u);
          assert.doesNotMatch(String(line), /10%/u);
          const other = await at(small, 16);
          await other.out(16 * DAY);
          await other.generate();
          assert.deepEqual(await cents(other), ['84000'], 'another record');

          const back = await at(small, 3);
          back.next.booking = await back.book();
          await publish(back, 'record', ['1.00', '', '']);
          const page = await back.get(true);
          assert.match(words(page), /CAD 1\.00 per day/u);
          assert.match(
            await confirm(
              back,
              await back.post(controls(page, 'name="priceEnd"')),
            ),
            /Take back the price agreed/u,
          );
          await back.out(3 * DAY);
          await back.generate();
          assert.deepEqual(await cents(back), ['27000'], 'a price taken back');
        },
      );

      await t.test(
        'agreed for a small one, a large one booked instead: refused until it is agreed again',
        async () => {
          const on = await at(small, 3);
          const held = await on.book();
          await publish(on, 'record', ['80.00', '300.00', '']);
          await on.step('cancel', { ...on.ref(held), reason: 'Another' });
          on.next.kind = large;
          await on.out(3 * DAY);
          assert.match(
            await on.refused(),
            /was agreed for something else than what is on it now/u,
          );
          await publish(on, 'record', ['', '500.00', '']);
          await on.generate();
          assert.deepEqual(await cents(on), ['50000']);
        },
      );

      await t.test(
        'a start moved earlier: the agreed price is still the one charged',
        async () => {
          const on = await at(small, 3);
          on.next.booking = await on.book();
          await publish(on, 'record', ['50.00', '', '']);
          await on.startAt('2026-05-02T09:00');
          await on.out(3 * DAY);
          await on.generate();
          assert.deepEqual(await cents(on), ['15000']);
        },
      );

      await t.test(
        'an exchange for another kind keeps the price; so does a kind changed before the first bill',
        async () => {
          const on = await at(small, 10);
          const back = await on.out(null);
          on.next.kind = large;
          await back.exchange(4 * DAY);
          await back(10 * DAY);
          await on.generate();
          assert.deepEqual(await cents(on), ['60000'], 'week 330 + 3 x 90');

          const moved = await at(large, 7);
          const home = await moved.out(null);
          await moveKind(
            world,
            'pumps',
            moved.booked[0]!,
            { from: large, to: small },
            Date.parse('2026-05-09T15:00:00.000Z'),
          );
          await home(7 * DAY);
          await moved.generate();
          assert.deepEqual(
            await cents(moved),
            ['60000'],
            'a kind changed in mid-hire repriced the hire',
          );
        },
      );

      await t.test(
        'one customer, a small and a large one on the same list page: each has its own price',
        async () => {
          const party = await world.customer('Both kinds');
          const pair = [await at(small, 3, party), await at(large, 3, party)];
          for (const on of pair) await on.out(3 * DAY);
          const { chargesSoFar, entry } = world.app.runtime;
          const entity = `northstar.app:entity.${PUMPS.local}`;
          const records = await Promise.all(
            pair.map(async ({ recordId }) => ({
              recordId,
              revision: (await world.world.read(PUMPS.local, recordId))
                .revision,
            })),
          );
          // The read a list with a "Charge so far" column makes.
          const read = await entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              chargesSoFar.read(view, {
                quoteQueryId: chargesSoFar.quoteFor(view, entity)!,
                company: COMPANY,
                records,
              }),
          );
          assert.equal(read.status, 'read');
          assert.deepEqual(
            pair.map(({ recordId }) => {
              const cell = read.status === 'read' && read.cells[recordId];
              return cell && cell.status === 'charge' ? cell.unbilled : cell;
            }),
            ['270.00', '600.00'],
            'a record of the page took the price of another kind',
          );
        },
      );

      await t.test(
        'billed every week: a kind changed between two bills changes nothing; a price agreed after the first bill counts from the next',
        async () => {
          const big = await named(world, 'sizes', 'Big');
          const little = await named(world, 'sizes', 'Little');
          const week = async (kind: string) => {
            const on = await hire(MIXERS, '2026-05-04T09:00', 21);
            on.next.kind = kind;
            on.next.booking = await on.book();
            return on;
          };
          const first = await week(big);
          await publish(first, 'group', LARGE);
          await publish(await week(little), 'group', SMALL);

          const back = await first.out(null);
          await first.elapsed(7 * DAY + HOUR);
          await first.generate();
          assert.deepEqual(await cents(first), ['60000']);
          await first.issue();
          await moveKind(
            world,
            'mixers',
            first.booked[0]!,
            { from: big, to: little },
            Date.parse('2026-05-12T15:00:00.000Z'),
          );
          assert.match(
            words(await first.get(true)),
            /billed through 2026-05-1[01], and billed time keeps its price: no price per day, CAD 600\.00 per week/u,
          );
          const second = await week(big);
          const next = await second.out(null);
          await second.elapsed(7 * DAY + HOUR);
          await second.generate();
          await second.issue();
          await next(14 * DAY);
          await second.generate();
          assert.deepEqual(await cents(second), ['60000', '60000']);

          assert.match(
            await publish(first, 'record', ['', '500.00', '']),
            /It counts from 2026-05-11, the first time of this record not billed yet/u,
          );
          await first.elapsed(14 * DAY);
          await back(14 * DAY);
          await first.generate();
          assert.deepEqual(
            await cents(first),
            ['60000', '50000'],
            'the second week was not billed at the agreed price',
          );
        },
      );

      t.diagnostic(await databaseSize(pool));
    });
  },
);
