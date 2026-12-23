// postgres-suite: postgres-304 (estimate 200 s)
/**
 * HIRE-CORRECT-1, slice 2: what a hand-over or return put right on the page does
 * to the bill. Worked out by hand at 30.00 for each started day: 7 days are
 * 210.00, 5 days 150.00 and 10 days 300.00. The page is read as a person reads
 * it; the clock is the test's.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  DAY,
  type HireRule,
  type Hires,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const NS = 'northstar.app:';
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
type Hire = Awaited<ReturnType<Hires['hire']>>;
const TASK = {
  handOver: 'correct_hand_over',
  back: 'correct_return',
  never: 'never_happened',
} as const;

/** One of the three buttons, as a person presses it. */
async function put(
  on: Hire,
  task: keyof typeof TASK,
  when?: string,
): Promise<{ shown: string; press: () => Promise<string> }> {
  const action = {
    compositionAction: `${NS}action.custom_hires_tools_${TASK[task]}`,
  };
  const form = await on.post(action);
  const taskToken = /name="taskToken" value="([^"]+)"/u.exec(form.html)?.[1];
  assert.ok(taskToken, words(form.html).slice(-900));
  const review = await on.post({
    ...action,
    taskToken,
    taskStage: 'prepare',
    [`${NS}input.custom_hires_tools_${TASK[task]}_reason`]: 'Recorded wrongly',
    ...(when && { bookingWhen: when }),
  });
  const preparedId = /name="preparedId" value="([^"]+)"/u.exec(
    review.html,
  )?.[1];
  return {
    shown: words(review.html),
    press: async () => {
      assert.ok(preparedId, words(review.html).slice(-1500));
      return words(
        (
          await on.post({
            ...action,
            taskToken,
            preparedId,
            taskStage: 'confirm',
          })
        ).html,
      );
    },
  };
}
const says = (text: string, ...all: readonly string[]) => {
  for (const one of all) assert.ok(text.includes(one), `${one}\n${text}`);
};
const done = async (press: Promise<string>) =>
  assert.match(await press, /: done|Recorded|is done/u);

test(
  'the bill of a hire whose hand-over or return is put right',
  { timeout: 1_200_000 },
  async (t) => {
    await withHires(
      'hire-corrections-bills',
      [HIRES],
      false,
      async (hires) => {
        const { app, pool, world, hire, customer } = hires;
        const first = await hire(HIRES, AGREED, 2);
        const form = controls(
          await first.get(true),
          'name="priceAmount0"',
          `name="pricePlan" value="${HIRES.rule}"`,
        );
        const priced = await first.post({
          ...form,
          priceAmount0: '30',
          priceFrom: '2026-01-01',
        });
        assert.equal(
          (await first.post(controls(priced.html, 'confirmationGrant'))).status,
          303,
          words(priced.html),
        );
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const ready = readyPages({ app, pool }, HIRES.local);
        const billed = async (on: Hire) =>
          (await ready.standing(on)).map((l) => l.cents);

        await t.test(
          'nothing issued: another return bills the new time, and a hand-over that never was bills nothing',
          async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(7 * DAY);
            await on.elapsed(8 * DAY);
            await on.generate();
            assert.deepEqual(await billed(on), ['21000']);
            const later = await put(on, 'back', '2026-05-14T10:00');
            says(
              later.shown,
              'came back on 2026-05-14 10:00, not on 2026-05-11 10:00.',
            );
            await on.elapsed(11 * DAY);
            const moved = await put(on, 'back', '2026-05-14T10:00');
            says(
              moved.shown,
              'Price: CAD 300.00 before tax. For what is recorded now: CAD 210.00.',
            );
            assert.doesNotMatch(moved.shown, /invoiced already/u);
            await done(moved.press());
            await on.generate();
            assert.deepEqual(await billed(on), ['30000']);
            const back = await put(on, 'never');
            says(back.shown, 'The return of One on 2026-05-14 10:00 never');
            await done(back.press());
            const never = await put(on, 'never');
            says(
              never.shown,
              'The hand-over of One on 2026-05-04 10:00 never happened.',
              'Price: CAD 0.00 before tax.',
            );
            await done(never.press());
            says(
              await on.refused(),
              'It was never handed over, so there is nothing to charge.',
            );
          },
        );

        await t.test(
          'issued: the invoice stays, what is too much is said to the cent, and once credited nothing more is asked',
          async () => {
            const party = await customer('Back early');
            const on = await hire(HIRES, AGREED, 90, party);
            await on.out(7 * DAY);
            await on.elapsed(8 * DAY);
            await on.generate();
            const [line] = await ready.standing(on);
            await books.issue(line!, '2026-05-12', '210');
            const earlier = await put(on, 'back', '2026-05-09T10:00');
            says(
              earlier.shown,
              'Price: CAD 150.00 before tax. For what is recorded now: CAD 210.00.',
              'CAD 210.00 is invoiced already, and that invoice does not change. That is CAD 60.00 too much: give a credit for CAD 60.00.',
            );
            await done(earlier.press());
            assert.match(await on.refused(), /that needs a credit/u);
            await (
              await books.credit(party, line!, '60', '2026-05-12')
            ).issue();
            const settled = await on.generate();
            says(settled, 'Nothing new to charge.');
            assert.doesNotMatch(settled, /by hand/u);
          },
        );

        await t.test(
          'issued, taken back, credited, and out again later: what is owed again is said to the cent, never billed nothing in silence',
          async () => {
            const party = await customer('Out later');
            const on = await hire(HIRES, AGREED, 90, party);
            await on.out(7 * DAY);
            await on.elapsed(8 * DAY);
            await on.generate();
            const [line] = await ready.standing(on);
            await books.issue(line!, '2026-05-12', '210');
            await done((await put(on, 'never')).press());
            const never = await put(on, 'never');
            says(
              never.shown,
              'That is CAD 210.00 too much: give a credit for CAD 210.00.',
            );
            await done(never.press());
            says(
              await on.refused(),
              'It was never handed over. CAD 210.00 is billed: credit it.',
            );
            await (
              await books.credit(party, line!, '210', '2026-05-12')
            ).issue();
            says(
              await on.refused(),
              'It was never handed over, so there is nothing to charge. What was billed was credited.',
            );
            // It goes out for real, and is back five days later.
            await on.elapsed(9 * DAY);
            await on.move('start');
            await on.elapsed(14 * DAY);
            await on.move('return');
            const again = await on.generate();
            says(again, 'bill CAD 150.00 by hand');
            says(words(await on.get()), 'bill CAD 150.00 by hand');
            assert.deepEqual(await billed(on), ['21000']);
          },
        );

        await t.test(
          'before the hire begins: said with its way out before the yes, and that way works',
          async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(7 * DAY);
            await on.elapsed(8 * DAY);
            const early = await put(on, 'handOver', '2026-05-03T10:00');
            says(
              early.shown,
              'After this its charge cannot be worked out:',
              'was handed over on',
              'before this record starts',
            );
            await done(early.press());
            says(await on.refused(), 'before this record starts');
            await on.startAt('2026-05-03T10:00');
            await on.generate();
            assert.deepEqual(await billed(on), ['24000']);
          },
        );
      },
      { onTestClock: true, credits: true },
    );
  },
);
