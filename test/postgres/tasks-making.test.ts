// postgres-suite: postgres-729 (estimate 510 s)
/**
 * TASKS-MAKING: ten of the forty everyday tasks (11, 12, 13, 16, 22, 25, 32 to
 * 35), one after the other in one fabrication shop that starts blank. Each is
 * done by the person the task names with that person's role only, with the
 * text's own amounts; then taken back; then done once more. "TODAY WRONG" and
 * "TODAY MISSING" assert what the program does now, and turn red with the cure.
 * The record is `docs/execution/packets/TASKS-MAKING.md`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as frames from '../helpers/tasks-making-frames.js';
import * as goods from '../helpers/tasks-making-goods.js';
import { withShop } from '../helpers/tasks-making-world.js';

type Books = Readonly<Record<string, string>>;
/** What the accounts gained between two moments; empty ones left out. */
const gained = (from: Books, to: Books) =>
  Object.fromEntries(
    [...new Set([...Object.keys(from), ...Object.keys(to)])]
      .sort()
      .map(
        (code) =>
          [
            code,
            (Number(to[code] ?? 0) - Number(from[code] ?? 0)).toFixed(2),
          ] as const,
      )
      .filter(([, net]) => Number(net) !== 0),
  );
/** The typed quantity of a received or finished line, by a one-company role. */
const NOT_READ =
  "MODULE_VALIDATION_OPERAND_UNREADABLE Enter a positive quantity in the selected item's base unit.";

test(
  'a fabrication shop, from a quote to its own frame',
  { timeout: 1_700_000 },
  (t) =>
    withShop('tasks-making', async (s) => {
      const of = await goods.things(s);
      let sale = '';
      let work = '';
      let bought: goods.Bought | undefined;

      await t.test(
        '11 a quote of 4 at 310.00 is an order of 1,240.00 by one press, once; cancelled, it can be ordered again',
        async () => {
          assert.deepEqual(
            await s.books(),
            {},
            'the company did not start blank',
          );
          sale = await goods.quoteToOrder(s, of);
        },
      );

      let cancelled: goods.Cancelled | undefined;
      await t.test(
        '12 five frames need 20 bars and 5 kits, all missing; four need 16 and 4',
        async () => {
          ({ work, cancelled } = await goods.whatIsNeeded(s, of));
          assert.equal(cancelled.committed, '0', 'the store still counts them');
        },
      );
      await t.test(
        'TODAY WRONG 12: a cancelled work order still says that 16 bars and 4 kits are to order, expected none',
        () => assert.deepEqual(cancelled!.toOrder, ['16', '4']),
      );

      await t.test(
        '13 a request of 468.00: Omar cannot say yes, Nora refuses with a reason, he changes it, she agrees',
        async () => {
          await goods.askAndApprove(s, of);
        },
      );

      await t.test(
        'TODAY MISSING 16: a person whose role holds in one company cannot type what arrived; the owner types the same line',
        async () =>
          assert.equal(await goods.receivedLineRefused(s, of), NOT_READ),
      );
      await t.test(
        '16 24 bars and 6 kits in two parts: 356.00 and 8 to come, 468.00, one arrival back, and again',
        async () => {
          bought = await goods.inTwoParts(s, of);
          const day7 = {
            bars: '16 / 224.00',
            kits: '6 / 132.00',
            books: { '1200': '356.00', '2400': '-356.00' },
            coming: '8',
          };
          const day9 = {
            bars: '24 / 336.00',
            kits: '6 / 132.00',
            books: { '1200': '468.00', '2400': '-468.00' },
            coming: '0',
          };
          assert.deepEqual(bought.seen, {
            day7,
            day9,
            undone: day7,
            again: day9,
          });
        },
      );

      await t.test(
        '22 the goods billed at 468.00, 23.40 of freight by value: a bar 14.70, a kit 23.10, 491.40 paid; undone, and again',
        async () => {
          const seen = await goods.freightAndPay(s, of, bought!);
          const plain = { bars: '24 / 336.00', kits: '6 / 132.00' };
          // 24 x 14.70 and 6 x 23.10.
          const dearer = { bars: '24 / 352.80', kits: '6 / 138.60' };
          const once = {
            shares: ['5.60', '6.60', '11.20'],
            billed: {
              ...plain,
              books: { '1200': '468.00', '2000': '-468.00' },
            },
            carried: {
              ...plain,
              books: { '1200': '468.00', '2000': '-491.40', '6000': '23.40' },
            },
            inStock: {
              ...dearer,
              books: { '1200': '491.40', '2000': '-491.40' },
            },
            after: {
              ...dearer,
              books: { '1010': '-491.40', '1200': '491.40' },
            },
          };
          const before = {
            ...plain,
            books: { '1200': '468.00', '2400': '-468.00' },
          };
          assert.deepEqual(seen, {
            before,
            first: once,
            costOff: {
              ...plain,
              books: { '1010': '-491.40', '1200': '468.00', '6000': '23.40' },
            },
            undone: before,
            again: once,
          });
        },
      );

      await t.test(
        '25 20 bars and 5 kits cost the work order 409.50; 58.80 and 23.10 are left; all back, and again',
        async () => {
          const seen = await goods.material(s, of, work);
          const before = {
            bars: '24 / 352.80',
            kits: '6 / 138.60',
            books: { '1010': '-491.40', '1200': '491.40' },
            cost: '0.00',
          };
          const taken = {
            bars: '4 / 58.80',
            kits: '1 / 23.10',
            books: { '1010': '-491.40', '1200': '81.90', '5000': '409.50' },
            cost: '409.50',
          };
          assert.deepEqual(seen, {
            before,
            taken,
            undone: before,
            again: taken,
          });
        },
      );

      await t.test(
        '32 30 % of 5,000.00 is 1,500.00, with 3,500.00 to go; 80 % more is refused; void, and again',
        async () => {
          const seen = await frames.partOfProject(s);
          const books = { '1100': '1500.00', '4000': '-1500.00' };
          assert.deepEqual(gained(seen.before, seen.billed), books);
          assert.deepEqual(seen.amounts, ['1200.00', '300.00']);
          assert.deepEqual(seen.at30, {
            percents: ['30', '30'],
            billed: '1500.00',
            toGo: '3500.00',
          });
          assert.match(
            seen.tooMuch,
            /Design on Canopy cannot be billed above 100 %\. Billed so far: 30 % \(300\.00\), so at most 70 % more\./u,
          );
          assert.deepEqual(seen.undone, seen.before);
          assert.deepEqual(seen.at0, {
            percents: ['0', '0'],
            billed: '0.00',
            toGo: '5000.00',
          });
          assert.equal(seen.owed, '1500.00');
          assert.deepEqual(gained(seen.before, seen.after), books);
        },
      );

      let finish:
        Awaited<ReturnType<typeof frames.framesIntoStock>> | undefined;
      await t.test(
        '33 75.00 of galvanising and five numbered frames at 96.90, 484.50 in all, one press each; undone, and again',
        async () => {
          finish = await frames.framesIntoStock(s, of, work);
          const { before, billed, first, finished, undone, again } = finish;
          assert.equal(before.cost, '409.50');
          assert.equal(billed.cost, '484.50');
          assert.deepEqual(gained(before.books, billed.books), {
            '2000': '-75.00',
            '6000': '75.00',
          });
          assert.equal(first, '1 / 96.90');
          assert.equal(finished.frames, '5 / 484.50');
          assert.equal(finished.cost, '0.00');
          // The cost of goods sold and of the work outside comes back.
          assert.deepEqual(gained(before.books, finished.books), {
            '1200': '484.50',
            '2000': '-75.00',
            '5000': '-409.50',
          });
          assert.deepEqual(undone, billed);
          assert.deepEqual(again, finished);
        },
      );
      await t.test('33 five numbers in one press are refused in words', () =>
        assert.match(
          finish!.together,
          /Put finished goods into stock one line at a time: one item, one quantity\. Take the other lines off\./u,
        ),
      );
      await t.test(
        'TODAY MISSING 33: a person whose role holds in one company cannot type the finished frame; the owner types it',
        () => assert.equal(finish!.own, NOT_READ),
      );

      let shipped: Awaited<ReturnType<typeof frames.shippedInTwo>> | undefined;
      await t.test(
        '34 three shipped and one still owed, then none; 1,240.00 billed, 387.60 of cost; one back is 310.00; and again',
        async () => {
          shipped = await frames.shippedInTwo(s, of, sale);
          const { before, day25, day27, returned, again } = shipped;
          const from = (to: { books: Books }) => gained(before.books, to.books);
          assert.deepEqual(
            [day25, day27, returned, again].map(({ frames, owed }) => [
              frames,
              owed,
            ]),
            [
              ['2 / 193.80', '1'],
              ['1 / 96.90', '0'],
              ['2 / 193.80', '1'],
              ['1 / 96.90', '0'],
            ],
          );
          assert.deepEqual(from(day25), {
            '1200': '-290.70',
            '5000': '290.70',
          });
          const all = {
            '1100': '1240.00',
            '1200': '-387.60',
            '4000': '-1240.00',
            '5000': '387.60',
          };
          assert.deepEqual(from(day27), all);
          assert.deepEqual(from(returned), {
            '1100': '930.00',
            '1200': '-290.70',
            '4000': '-930.00',
            '5000': '290.70',
          });
          assert.deepEqual(from(again), all);
          assert.deepEqual(
            [shipped.total, shipped.owes, shipped.credited, shipped.owesAgain],
            ['1240.00', '1240.00', '310.00', '1240.00'],
          );
        },
      );
      await t.test(
        'TODAY MISSING 34: a person whose role holds in one company is not told what is still owed on an order',
        () =>
          assert.match(
            shipped!.told,
            /^Order lines taken and still owed Not shown to you\./u,
          ),
      );

      let own: Awaited<ReturnType<typeof frames.oneForOurselves>> | undefined;
      await t.test(
        '35 by hand: a frame out of stock, 96.90 of equipment, nothing this month and 4.04 the next; undone, and again',
        async () => {
          own = await frames.oneForOurselves(s, of);
          const { before, first, undone, again } = own;
          const from = (to: { books: Books }) => gained(before.books, to.books);
          assert.equal(before.frames, '1 / 96.90');
          for (const [round, assets] of [
            [first, ['#1 96.90']],
            [again, ['#1 96.90 taken back', '#2 96.90']],
          ] as const) {
            assert.equal(round.after.frames, '0 / 0.00');
            // On its way it stands in cost of sales until the journal.
            assert.deepEqual(from(round.taken), {
              '1200': '-96.90',
              '5000': '96.90',
            });
            assert.deepEqual(from(round.after), {
              '1200': '-96.90',
              '1500': '96.90',
            });
            assert.deepEqual(round.assets, assets);
            assert.deepEqual(round.thisMonth, ['0.00']);
            assert.deepEqual(round.nextMonth, ['4.04']);
          }
          assert.deepEqual(undone, before);
        },
      );
      await t.test(
        'TODAY MISSING 35: goods in stock cannot be put in service as our own equipment by one act',
        () => assert.match(own!.direct, /fixedAsset\.costLineRefused/u),
      );

      await t.test(
        'the books at the end are the ten tasks together',
        async () => {
          // Bars 58.80 and a kit 23.10 are left; the galvaniser is not paid.
          assert.deepEqual(await s.books(), {
            '1010': '-491.40',
            '1100': '2740.00',
            '1200': '81.90',
            '1500': '96.90',
            '2000': '-75.00',
            '4000': '-2740.00',
            '5000': '387.60',
          });
          assert.deepEqual(
            [
              await s.shelf(of.bar),
              await s.shelf(of.kit),
              await s.shelf(of.frame),
            ],
            ['4 / 58.80', '1 / 23.10', '0 / 0.00'],
          );
        },
      );
    }),
);
