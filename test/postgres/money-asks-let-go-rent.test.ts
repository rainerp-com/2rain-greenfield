// postgres-suite: postgres-541 (estimate 700 s)
/**
 * MONEY-ASKS-1 on PostgreSQL: rent after "do not bill it again". At 30.00 for
 * each started day 7 days are 210.00 and 9 days 270.00. Rent billed ahead:
 * 1,000.00 and a waiver of 120.00 for 28 days, back after 10.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AHEAD, withAheadHires } from '../helpers/credit-ahead-world.js';
import { done, put, says } from '../helpers/hire-corrections.js';
import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import { billAgain, letGo, NOTHING_TO_CREDIT } from '../helpers/let-go.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import {
  controls,
  DAY,
  HOUR,
  type HireRule,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'end',
  rule: 'Day rate',
  units: ['day'],
  prices: ['30'],
  corrections: true,
} as const satisfies HireRule;
const AGREED = '2026-05-04T10:00';

test('rent corrected after "do not bill it again"', { timeout: 900_000 }, () =>
  withHires(
    'money-asks-let-go-rent',
    [HIRES],
    false,
    async (hires) => {
      const { app, pool, world, hire, customer } = hires;
      const first = await hire(HIRES, AGREED, 2);
      const priced = await first.post({
        ...controls(
          await first.get(true),
          'name="priceAmount0"',
          `name="pricePlan" value="${HIRES.rule}"`,
        ),
        priceAmount0: '30',
        priceFrom: '2026-01-01',
      });
      assert.equal(
        (await first.post(controls(priced.html, 'confirmationGrant'))).status,
        303,
      );
      await publishedEarlier({ pool });
      const books = await hireInvoices({ app, pool, world });
      const ready = readyPages({ app, pool }, HIRES.local);
      /** Out for 7 days, back, 210.00 issued, and that is let go. */
      const waived = async (name: string) => {
        const on = await hire(HIRES, AGREED, 90, await customer(name));
        await on.out(7 * DAY);
        await on.elapsed(12 * DAY);
        await on.generate();
        const [line] = await ready.standing(on);
        assert.equal(line!.cents, '21000');
        await books.issue(line!, '2026-05-12', '210');
        await letGo(world, HIRE_INVOICE, line!.invoice);
        return { on, line: line! };
      };
      const cents = async (on: Awaited<ReturnType<typeof hire>>) =>
        (await on.lines()).map((l) => l.cents).sort();
      const back = async (on: Awaited<ReturnType<typeof hire>>, when: string) =>
        done((await put(on, 'back', when)).press());

      // Two days more: 60.00, and never the 210.00 again.
      const { on, line } = await waived('Longer');
      says((await on.prepare()).shown, 'Nothing new to charge.');
      await back(on, '2026-05-13T10:00');
      await on.generate();
      assert.deepEqual(await cents(on), ['21000', '6000']);
      const second = (await ready.standing(on)).find(
        (l) => l.cents === '6000',
      )!;
      await books.issue(second, '2026-05-14', '60');
      // Corrected with no change of price: nothing is to bill by hand.
      await back(on, '2026-05-13T09:00');
      const { shown } = await on.prepare();
      assert.doesNotMatch(shown, /by hand/u, 'waived rent is asked by hand');
      says(shown, 'Nothing new to charge.');
      assert.doesNotMatch(words(await on.get()), /by hand/u);
      // One day less: 30.00 of the invoice that stands, not of the other.
      const less = await put(on, 'back', '2026-05-12T10:00');
      says(
        less.shown,
        'CAD 210.00 of the cost is not to be billed',
        'That is CAD 30.00 too much',
      );
      assert.match(less.shown, NOTHING_TO_CREDIT);
      // Four days: the 60.00 that is invoiced, and nothing of the 210.00.
      says(
        (await put(on, 'back', '2026-05-08T10:00')).shown,
        'That is CAD 60.00 too much',
      );
      await billAgain(world, HIRE_INVOICE, line.invoice);
      await on.generate();
      assert.deepEqual(await cents(on), ['21000', '21000', '6000']);
      says((await on.prepare()).shown, 'Nothing new to charge.');

      // A later start inside the waived week, with the week after it invoiced:
      // 11 days are 330.00, 4 of them (120.00) waived and 210.00 invoiced.
      const later = await waived('Later start');
      await later.on.elapsed(15 * DAY);
      await back(later.on, '2026-05-18T10:00');
      await later.on.generate();
      const week2 = (await ready.standing(later.on)).find(
        (l) => l.line !== later.line.line,
      )!;
      assert.equal(week2.cents, '21000');
      await books.issue(week2, '2026-05-18', '210');
      const moved = await put(later.on, 'handOver', '2026-05-07T10:00');
      says(moved.shown, 'CAD 120.00 of the cost is not to be billed');
      await done(moved.press());
      assert.doesNotMatch(
        words(await later.on.get()),
        /too much|give a credit|by hand/u,
        'waived days are taken off the invoice that stands',
      );
      says((await later.on.prepare()).shown, 'Nothing new to charge.');

      // Shorter, and nothing else was invoiced: no credit is asked for.
      const short = await waived('Shorter');
      await back(short.on, '2026-05-09T10:00');
      const page = words(await short.on.get());
      assert.doesNotMatch(page, /give a credit|credit it/iu);
      await billAgain(world, HIRE_INVOICE, short.line.invoice);
      await short.on.generate();
      assert.deepEqual(await cents(short.on), ['15000', '21000']);
    },
    { onTestClock: true },
  ),
);

test('rent billed ahead, let go, and back early', { timeout: 900_000 }, () =>
  withAheadHires('money-asks-let-go-ahead', AHEAD, async (w) => {
    const on = await w.late(AHEAD, 10);
    assert.match(words(await on.get()), /Billed 336\.00 ahead/u);
    await letGo(w.hires.world, HIRE_INVOICE, on.invoice);
    const page = words(await on.get());
    assert.doesNotMatch(
      page,
      /Billed [\d.,]+ ahead/u,
      'waived rent is given back',
    );
    assert.match(page, NOTHING_TO_CREDIT);
    assert.equal((await w.seen(on)).preparedId, undefined);
    await billAgain(w.hires.world, HIRE_INVOICE, on.invoice);
    await on.generate();
    const made = (await on.lines()).filter((l) => l.invoice !== on.invoice);
    assert.deepEqual(made.map((l) => l.cents).sort(), ['70000', '8400']);
  }),
);

const WEEKS = {
  local: 'custom_machine_hires',
  label: 'Machine hires',
  tools: 'Machines',
  schedule: 'days7',
  rule: 'Daily',
  units: ['day'],
  prices: ['30'],
  downTime: true,
} as const satisfies HireRule;
const START = '2026-05-04T09:00';

test(
  'down time inside a week that was let go is given back on no bill and no credit',
  { timeout: 900_000 },
  () =>
    withHires(
      'money-asks-let-go-down',
      [WEEKS],
      false,
      async (hires) => {
        const { app, pool, world, hire, customer, review } = hires;
        const first = await hire(WEEKS, START, 14);
        const priced = await first.post(
          controls(
            (await review(first, WEEKS.prices)).html,
            'confirmationGrant',
          ),
        );
        assert.equal(priced.status, 303);
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const ready = readyPages({ app, pool }, WEEKS.local);
        const steps = pauseSteps({ pool, world }, WEEKS);
        type Hire = Awaited<ReturnType<typeof hire>>;
        const at = (days: number) =>
          new Date(
            Date.parse('2026-05-04T15:00:00.000Z') + days * DAY,
          ).toISOString();
        const cents = async (on: Hire) =>
          (await on.lines()).map((line) => line.cents);
        /** Week 1 is 7 x 30.00 = 210.00, issued, and that is let go. */
        const waived = async (name: string) => {
          const on = await hire(WEEKS, START, 14, await customer(name));
          await on.out(null);
          await on.elapsed(7 * DAY + HOUR);
          await on.generate();
          const [line] = await ready.standing(on);
          await books.issue(line!, '2026-05-11', '210');
          await letGo(world, HIRE_INVOICE, line!.invoice);
          return { on, line: line! };
        };
        const GIVEN_BACK =
          /smaller by it|too much|more than the time|credit it/u;

        // It goes on: days 3 and 4 were down, and week 2 costs all of 210.00.
        const { on, line } = await waived('Goes on');
        await on.elapsed(8 * DAY);
        await steps.down(on, at(2), at(4));
        assert.doesNotMatch(words(await on.get()), GIVEN_BACK);
        await on.elapsed(14 * DAY + HOUR);
        const shown = await on.generate();
        assert.doesNotMatch(shown, GIVEN_BACK);
        assert.deepEqual(
          await cents(on),
          ['21000', '21000'],
          'waived days came off a bill that is paid',
        );
        // Billed after all: the 5 days of week 1 that count are 150.00, once;
        // weeks 2 and 3 are 210.00 each, so 19 days are 570.00 in all.
        await billAgain(world, HIRE_INVOICE, line.invoice);
        await on.elapsed(21 * DAY);
        await on.move('return');
        await on.elapsed(21 * DAY + HOUR);
        for (let week = 1; week <= 3; week += 1) await on.generate();
        assert.deepEqual(
          (await ready.standing(on)).map((l) => l.cents).sort(),
          ['15000', '21000', '21000'],
        );
        says((await on.prepare()).shown, 'Nothing new to charge.');

        // Week 2 is invoiced already, and then a day of it was down too. Bill 3
        // is 18 days, 540.00, less 150.00 and 210.00; bill 4 is a whole week.
        // The same where no day of week 1 was down: 210.00 is waived.
        const weekly = async (name: string, down: boolean) => {
          const { on, line } = await waived(name);
          /** The bill of that week, made on its last day and issued. */
          const week = async (of: number, cents: string, why = name) => {
            await on.elapsed(of * 7 * DAY + HOUR);
            await on.generate();
            const made = (await on.lines()).at(-1)!;
            assert.equal(made.cents, cents, why);
            const dated = new Date(Date.UTC(2026, 4, 4 + of * 7));
            await books.issue(
              made,
              dated.toISOString().slice(0, 10),
              String(Number(cents) / 100),
            );
            return made;
          };
          const second = await week(2, '21000');
          if (down) await steps.down(on, at(2), at(4));
          assert.doesNotMatch(
            words(await on.get()),
            GIVEN_BACK,
            'waived days are asked back from the invoice that stands',
          );
          await steps.down(on, at(9), at(10));
          await week(3, '18000');
          await week(
            4,
            '21000',
            'the waived days came off the bill after next',
          );
          assert.doesNotMatch(words(await on.get()), /cannot be worked out/u);
          return { on, line, second };
        };
        await weekly('No day down in week 1', false);
        const { on: both, second } = await weekly('Both weeks', true);

        // FIXTURE: a bill printed for days of the waived week and of the next.
        // Nobody can tell what is left, so nothing is drafted, in words.
        const client = await pool.connect();
        try {
          await client.query('SET session_replication_role = replica');
          await client.query(
            'UPDATE platform.billing_charge_lines SET period_start=$2, covers=NULL WHERE line_id=$1',
            [second.line, at(5)],
          );
        } finally {
          await client.query('RESET session_replication_role');
          client.release();
        }
        await both.elapsed(35 * DAY + HOUR);
        const before = (await cents(both)).length;
        assert.match(
          await both.generate(),
          /What is left to bill cannot be worked out, so nothing is drafted/u,
        );
        assert.equal(
          (await cents(both)).length,
          before,
          'something was drafted although nobody can tell what is left',
        );
        // What is surely too much is still said: 13 days are 390.00, and the
        // three bills that stand are 600.00.
        await steps.down(both, at(14), at(34));
        assert.match(
          words(await both.get()),
          /Billed 210\.00 more than the time costs so far/u,
          'too much on the bills that stand is hidden',
        );
      },
      { onTestClock: true },
    ),
);
