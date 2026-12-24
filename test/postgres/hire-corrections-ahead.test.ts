// postgres-suite: postgres-314 (estimate 130 s)
/**
 * HIRE-CORRECT-1 beside CREDIT-AHEAD-1: under a rule that bills ahead and gives
 * back what was not used, the charges bill a credit again by themselves. Then
 * nothing of it is ever a person's to bill, or the same time is paid twice.
 * By hand: 28 days at 1,000.00 + 120.00; 10 days cost 700.00 + 84.00, 12 days
 * 800.00 + 96.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AHEAD, withAheadHires } from '../helpers/credit-ahead-world.js';
import { done, put } from '../helpers/hire-corrections.js';
import { words } from '../helpers/rate-hires.js';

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
