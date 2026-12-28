// postgres-suite: postgres-840 (estimate 480 s)
/**
 * FORTY-AGAIN-1, the start of the proof month: one company in one database that
 * does the first ten of the forty everyday tasks (FORTY-TASKS.md) in a row, by
 * clicking in the real sign-in, each by the person the text names where that
 * person can. Its books add up at the end. The design is the drafts of
 * Customize's own forms, there when the company opens: several of its parts
 * are still closed to a signed-in owner. For each task the clicks, the typed
 * fields and the seconds are printed. "TODAY MISSING" stands beside what a
 * person cannot do yet. The record is docs/execution/packets/FORTY-AGAIN-1.md.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { TEN_STEPS } from '../helpers/forty-again-design.js';
import * as ten from '../helpers/forty-again-ten.js';
import { withThreeInOne } from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';
import { countHands } from '../helpers/whole-shops.js';

test('the first ten tasks in a row', { timeout: 1_500_000 }, async (t) => {
  let hands: ReturnType<typeof countHands> | undefined;
  try {
    await withThreeInOne(
      t,
      async (shop) => {
        const task = async <T>(name: string, run: () => Promise<T>) => {
          const { clicks, entries } = hands!.total;
          const began = performance.now();
          let done: T | undefined;
          await t.test(name, async () => {
            done = await run();
          });
          const now = hands!.total;
          t.diagnostic(
            `HANDS ${name}: ${String(now.clicks - clicks)} clicks, ${String(now.entries - entries)} entries, ${((performance.now() - began) / 1000).toFixed(0)} s`,
          );
          assert.ok(done !== undefined, `${name}: the next tasks need it`);
          return done;
        };
        const ran = (run: Promise<unknown>) => run.then(() => true);
        const company = await task('1 open the books', async () => {
          const made = await ten.openTheBooks(shop);
          await ten.ownersMoney(shop);
          return made;
        });
        await task('2 the store, four items, the accounts of stock', () =>
          ran(ten.goodsAndAccounts(shop)),
        );
        const people = await task('3 four people, each with a role', () =>
          ten.fourSignIn(shop, company),
        );
        const { theo, priya } = people;
        await task('4 twelve customers from a file, ten good', () =>
          ran(ten.customersFromAFile(shop, priya)),
        );
        await task('5 two loaders bought, paid and in service', () =>
          ran(ten.twoLoaders(shop)),
        );
        const days = (from: number) =>
          [`${ten.day(from)}T09:00`, `${ten.day(5)}T09:00`] as const;
        const h1 = await task('6 two machines and their prices', async () => {
          await ten.twoMachines(shop);
          // A price is typed on a hire, so the first quote comes before it.
          const made = await ten.quote(
            theo,
            'H-1',
            'Aldo Reyes',
            days(3),
            '270',
          );
          await ten.machinesAndPrices(shop, made);
          return made;
        });
        await task('7 a job is Draft, Open and Closed', () =>
          ran(ten.trialJob(shop)),
        );
        await task('8 rent and a year of insurance', async () => {
          await ten.rentAndInsurance(shop, priya);
          // Its 120.00 is booked when the month is over (forty-again-month).
          assert.match(await ten.monthNotOver(shop, priya), /./u);
          return true;
        });
        await task('9 quoted, approved, signed and booked once', async () => {
          await ten.approved(shop, theo, h1);
          // Undo before the signature: a quote again, and approved again.
          await theo.press('Revise');
          await theo.press('Confirm Revise');
          await ten.approved(shop, theo, h1);
          await ten.aQuarterLater(shop);
          await ten.contracted(shop, people, h1, 'Aldo Reyes');
          const h2 = await ten.quote(
            theo,
            'H-2',
            'Tamsin Howe',
            days(4),
            '150',
          );
          await ten.approved(shop, theo, h2);
          await ten.contracted(shop, people, h2, 'Tamsin Howe');
          await ten.bookedOnce(shop, people, h1, h2);
          return true;
        });
        await task('10 a deposit of 400.00, and L-1 goes out', () =>
          ran(ten.deposit(shop, people, h1)),
        );
        await t.test('the books after ten tasks add up', async () => {
          const books = await ten.balances(shop);
          assert.deepEqual(books, {
            // 60,000.00 less 28,800.00, 850.00 and 1,440.00.
            '1010': '28910.00',
            '1050': '400.00',
            '1400': '1440.00',
            '1500': '28800.00',
            '2500': '-400.00',
            '3000': '-60000.00',
            '6050': '850.00',
          });
          assert.equal(
            Object.values(books).reduce((sum, net) => sum + Number(net), 0),
            0,
          );
        });
      },
      {
        // A role is given by the worker, after its decision is signed.
        worker: true,
        signing: true,
        onPage: (page) => {
          hands = countHands(page);
        },
        initial: () => threeInOneInitial(TEN_STEPS()),
      },
    );
  } finally {
    hands?.stop();
  }
});
