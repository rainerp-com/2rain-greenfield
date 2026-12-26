// postgres-suite: postgres-613 (estimate 400 s)
/**
 * RHYTHM-CUSTOMER-1 on PostgreSQL, through the product alone: Birch is billed
 * every month through its last day, Cedar each 28 days, whoever says nothing as
 * the company bills, all on one kind of hire. 90.00 a day, 330.00 a week,
 * 840.00 for 28 days; 1 June to 1 August is 2,010.00 under every rhythm.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hires, later } from '../helpers/proof-hire-price.js';
import { STANDARD } from '../helpers/proof-hire-designs.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  HIRE,
  historyOnTheClock,
  RHYTHM_STEPS,
  says,
  STORE,
  type Says,
} from '../helpers/rhythm-hires.js';

const [START, END] = ['2027-06-01T00:00', '2027-08-01T00:00'];

test(
  'one kind of hire, each customer’s rhythm',
  { timeout: 1_200_000 },
  async (t) => {
    await withProofWorld('billing-rhythm', RHYTHM_STEPS, async (w) => {
      await w.books();
      await historyOnTheClock(w);
      await w.clock('2027-05-01T09:00');
      const h = hires(w);
      const [birch, cedar, dune] = [
        await w.party('Birch'),
        await w.party('Cedar'),
        await w.party('Dune'),
      ];
      await says(w, 'party', birch, { day: 31 });
      await says(w, 'party', cedar, { days: 28 });
      await h.priced(HIRE, dune, STANDARD);
      const customer = async (name: string, what: Says) => {
        await w.clock('2027-05-01T09:00');
        const id = await w.party(name);
        await says(w, 'party', id, what);
        return id;
      };
      type Hire = Awaited<ReturnType<typeof h.hire>>;
      const out = async (customer: string) => {
        await w.clock('2027-05-20T09:00');
        const one = await h.hire(HIRE, customer, START, END);
        await one.book();
        await one.out();
        return one;
      };
      /** Pressed, and issued, at each moment: what stands billed after it. */
      const run = async (
        one: Hire,
        bills: readonly (readonly [string, readonly string[]])[],
      ) => {
        for (const [moment, stand] of bills) {
          if (moment === END) await one.back(moment);
          else await w.clock(moment);
          const before = (await one.amounts()).length;
          // One press bills one period.
          for (let left = stand.length - before; left > 1; left--)
            assert.equal(await one.generate(), 'succeeded');
          await h.billed(one, stand, `at ${moment}`);
          if (stand.length > before)
            await one.issue(later(moment, -0.5).slice(0, 10));
        }
        // Pressed again, twice at once: nothing more.
        await Promise.all([one.generate(), one.generate()]);
        assert.deepEqual(await one.amounts(), bills.at(-1)![1]);
      };

      await t.test(
        'Birch by the month, Cedar each 28 days, Dune as the company',
        async () => {
          await run(await out(birch), [
            ['2027-06-29T00:00', []],
            ['2027-07-01T00:00', ['1020.00']],
            [END, ['1020.00', '990.00']],
          ]);
          await run(await out(cedar), [
            // The company's own 28 days: also as soon as they are cheapest.
            ['2027-06-16T00:00', []],
            ['2027-06-17T00:00', ['840.00']],
            ['2027-07-27T00:00', ['840.00', '840.00']],
            [END, ['840.00', '840.00', '330.00']],
          ]);
          // The company's own rule stays: billed as soon as 28 days are cheapest.
          await run(await out(dune), [
            ['2027-06-17T00:00', ['840.00']],
            ['2027-07-01T00:00', ['840.00']],
            [END, ['840.00', '840.00', '330.00']],
          ]);
        },
      );

      await t.test(
        'the page and the press say whose rhythm it is',
        async () => {
          const one = await out(cedar);
          await w.clock('2027-06-29T00:00');
          assert.match(
            await one.page(),
            /Billed every 28 days, as the Customer says\./u,
          );
          const other = await out(dune);
          await w.clock('2027-06-17T00:00');
          assert.doesNotMatch(await other.page(), /as the Customer says/u);
        },
      );

      await t.test(
        'a customer who changes: a running hire keeps what was agreed',
        async () => {
          const pine = await customer('Pine', { days: 28 });
          await w.clock('2027-05-20T10:00');
          // Written down before the change, and agreed after it.
          const quoted = await h.hire(HIRE, pine, '2027-06-02T00:00', END);
          const running = await h.hire(HIRE, pine, START, END);
          await running.book();
          await w.clock('2027-05-31T12:00');
          await says(w, 'party', pine, { days: null, day: 31 });
          await quoted.book();
          await running.out();
          await quoted.out();
          await run(quoted, [
            ['2027-06-30T00:00', []],
            ['2027-07-01T00:00', ['930.00']],
          ]);
          await run(running, [
            ['2027-06-29T00:00', ['840.00']],
            [END, ['840.00', '840.00', '330.00']],
          ]);
        },
      );

      await t.test(
        'typed on a running hire: no day twice, none left out',
        async () => {
          const a = await out(cedar);
          await run(a, [['2027-06-29T00:00', ['840.00']]]);
          await w.clock('2027-07-10T09:00');
          await says(w, HIRE.local, a.id, { day: 31 });
          await run(a, [
            ['2027-07-10T09:05', ['840.00', '180.00']],
            [END, ['840.00', '180.00', '990.00']],
          ]);
          const b = await out(birch);
          await run(b, [['2027-07-01T00:00', ['1020.00']]]);
          await w.clock('2027-07-10T09:00');
          await says(w, HIRE.local, b.id, { days: 28 });
          await run(b, [
            ['2027-07-10T09:05', ['1020.00']],
            ['2027-07-27T00:00', ['1020.00', '660.00']],
            [END, ['1020.00', '660.00', '330.00']],
          ]);
          const c = await out(cedar);
          await run(c, [['2027-06-29T00:00', ['840.00']]]);
          await says(w, HIRE.local, c.id, { done: true });
          await run(c, [
            ['2027-07-27T00:00', ['840.00']],
            [END, ['840.00', '1170.00']],
          ]);
        },
      );

      await t.test(
        'a draft made under the old rhythm is made anew',
        async () => {
          const one = await out(cedar);
          await w.clock('2027-06-29T00:00');
          await h.billed(one, ['840.00']);
          await says(w, HIRE.local, one.id, { day: 31 });
          await w.clock('2027-07-01T00:00');
          await h.billed(one, ['1020.00']);
          await one.issue('2027-06-30');
          await run(one, [[END, ['1020.00', '990.00']]]);
        },
      );

      await t.test(
        'two answers on one record are refused by its name',
        async () => {
          const one = await out(cedar);
          await says(w, HIRE.local, one.id, { days: 14, day: 31 });
          await w.clock('2027-07-10T09:00');
          const refused = await one.generate();
          assert.match(refused, /The Hires says more than one thing/u);
          assert.deepEqual(await one.amounts(), []);
          await says(w, HIRE.local, one.id, { days: null });
          await h.billed(one, ['1020.00']);
        },
      );

      await t.test(
        'billed early by the company, then by the month: 180.00 and 990.00',
        async () => {
          const one = await out(dune);
          await run(one, [['2027-06-17T00:00', ['840.00']]]);
          await says(w, HIRE.local, one.id, { day: 31 });
          await run(one, [
            ['2027-06-29T00:00', ['840.00']],
            ['2027-07-01T00:00', ['840.00', '180.00']],
            [END, ['840.00', '180.00', '990.00']],
          ]);
        },
      );

      await t.test(
        'an agreement without a booking keeps what counted when it was made',
        async () => {
          const larch = await customer('Larch', { day: 31 });
          await h.priced(STORE, larch, STANDARD);
          const made = async (moment: string) => {
            await w.clock(moment);
            return h.hire(STORE, larch, START, END);
          };
          const first = await made('2027-05-20T09:00');
          await w.clock('2027-05-25T09:00');
          await says(w, 'party', larch, { day: null, days: 28 });
          const second = await made('2027-05-26T09:00');
          const bills = async (one: Hire, moment: string) => {
            await w.clock(moment);
            assert.equal(await one.generate(), 'succeeded');
            return one.amounts();
          };
          assert.deepEqual(await bills(first, '2027-06-29T00:00'), []);
          assert.deepEqual(await bills(second, '2027-06-29T00:00'), ['840.00']);
          assert.deepEqual(await bills(first, '2027-07-01T00:00'), ['1020.00']);
          assert.deepEqual(await bills(first, END), ['1020.00', '990.00']);
        },
      );
    });
  },
);
