// postgres-suite: postgres-20 (estimate 806 s)
/**
 * HIRE-CORRECT-1 beside CREDIT-AHEAD-1: under a rule that bills ahead and gives
 * back what was not used, the charges bill its own credits again by themselves,
 * and a person nothing of them. A credit somebody made by hand is one more
 * matter: on a hire that never went out the charges count it, else it is said.
 * By hand: 28 days at 1,000.00 + 120.00; 10 days cost 700.00 + 84.00, 12 days
 * 800.00 + 96.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AGREED,
  AHEAD,
  withAheadHires,
} from '../helpers/credit-ahead-world.js';
import { done, put } from '../helpers/hire-corrections.js';
import { DAY, HOUR, words } from '../helpers/rate-hires.js';

const HIRES = { ...AHEAD, corrections: true } as const;
const ROLE = `${HIRES.local}_${HIRES.tools.toLowerCase()}`;

test(
  'credited for day 10 and corrected on the page to day 12: 100.00 and 12.00 are billed, once, and nothing by hand',
  { timeout: 900_000 },
  async () => {
    await withAheadHires('hire-corrections-ahead', HIRES, async (w) => {
      const on = await w.late(HIRES, 10);
      await (await w.review(on)).confirm();
      await w.issueCredit(on);
      const later = await put(on, 'back', '2026-05-16T10:00', ROLE);
      assert.match(
        later.shown,
        /time that is added comes with the next charge/u,
      );
      assert.doesNotMatch(later.shown, /by hand/u);
      await done(later.press());
      assert.doesNotMatch(words(await on.get()), /by hand/u);
      const shown = await on.generate();
      assert.match(shown, /Total CAD 112\.00/u);
      assert.doesNotMatch(shown, /by hand/u);
      assert.deepEqual((await on.lines()).map((line) => line.cents).sort(), [
        '10000',
        '100000',
        '1200',
        '12000',
      ]);
      const again = (await on.prepare()).shown;
      assert.match(again, /Nothing new to charge/u);
      assert.doesNotMatch(again, /by hand/u);
    });
  },
);

test(
  '1,120.00 billed ahead, taken back, credited by hand as the page asks, and out again for 10 days: 784.00 is billed, once',
  { timeout: 900_000 },
  async () => {
    await withAheadHires('hire-corrections-ahead-again', HIRES, async (w) => {
      const { hires, books } = w;
      const party = await hires.customer('Out again');
      const on = await hires.hire(HIRES, AGREED, 90, party);
      await on.out(null);
      await on.elapsed(2 * HOUR);
      await on.generate();
      const lines = await on.lines();
      const { invoice } = lines[0]!;
      await books.issueAll(
        invoice,
        lines.map((line) => line.line),
        '2026-06-01',
        '1120',
      );
      const never = await put(on, 'never', undefined, ROLE);
      // Its own draft is refused for such a use, so a person makes the credit.
      assert.match(
        never.shown,
        /That is CAD 1120\.00 too much: HI-.{1,300} too much\. For it, give a credit for CAD 1120\.00 on HI-/u,
      );
      assert.doesNotMatch(never.shown, /drafts/u);
      await done(never.press());
      assert.match(
        await on.refused(),
        /It was never handed over\. CAD 1120\.00 is billed: give a credit for CAD 1120\.00 on HI-/u,
      );
      for (const { line, cents } of lines)
        await (
          await books.credit(
            party,
            { invoice, line },
            String(Number(cents) / 100),
            '2026-06-01',
          )
        ).issue();
      // Time paid ahead counts from the agreed start, whenever it goes out.
      await on.elapsed(3 * HOUR);
      await on.move('start');
      await on.elapsed(10 * DAY);
      await on.move('return');
      const shown = await on.generate();
      assert.match(shown, /Total CAD 784\.00/u);
      assert.doesNotMatch(shown, /by hand|Nothing new/u);
      assert.deepEqual((await on.lines()).map((line) => line.cents).sort(), [
        '100000',
        '12000',
        '70000',
        '8400',
      ]);
      const again = (await on.prepare()).shown;
      assert.match(again, /Nothing new to charge/u);
      assert.doesNotMatch(again, /by hand|give a credit/u);
    });
  },
);

test(
  'under the same rule a credit that a person gave is never lost: 336.00 credited by hand for day 10, really back on day 28',
  { timeout: 900_000 },
  async () => {
    await withAheadHires('hire-corrections-ahead-hand', HIRES, async (w) => {
      const party = await w.hires.customer('By hand');
      const on = await w.late(HIRES, 10, party);
      for (const [cents, amount] of [
        ['100000', '300'],
        ['12000', '36'],
      ] as const) {
        const { line, invoice } = (await on.lines()).find(
          (one) => one.cents === cents,
        )!;
        const note = await w.books.credit(
          party,
          { invoice, line },
          amount,
          '2026-06-01',
        );
        await note.issue();
      }
      const later = await put(on, 'back', '2026-06-01T10:00', ROLE);
      assert.match(later.shown, /bill CAD 336\.00 by hand/u);
      await done(later.press());
      const { shown } = await on.prepare();
      assert.match(shown, /bill CAD 336\.00 by hand/u);
      assert.doesNotMatch(shown, /Nothing new to charge/u);
      assert.match(words(await on.get()), /bill CAD 336\.00 by hand/u);
    });
  },
);
