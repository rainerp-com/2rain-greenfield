// postgres-suite: postgres-307 (estimate 200 s)
/**
 * CREDIT-AHEAD-1, the reader's question first: when an invoice for time billed
 * ahead can be issued, and so when there is anything to credit.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AGREED,
  AHEAD,
  withAheadHires,
} from '../helpers/credit-ahead-world.js';
import { DAY, HOUR } from '../helpers/rate-hires.js';

test(
  'an invoice for time billed ahead is issued only once that time has passed',
  { timeout: 900_000 },
  async () => {
    await withAheadHires(
      'credit-ahead-issue',
      AHEAD,
      async ({ hires: { hire }, books }) => {
        const on = await hire(AHEAD, AGREED, 90);
        await on.out(null);
        await on.elapsed(HOUR);
        await on.generate();
        const lines = await on.lines();
        assert.deepEqual(
          lines.map((l) => l.cents).sort(),
          ['100000', '12000'],
          'the first 28 days are not billed ahead',
        );
        const issue = (day: string) =>
          books.issueAll(
            lines[0]!.invoice,
            lines.map((l) => l.line),
            day,
            '1120',
          );
        await assert.rejects(issue('2026-05-04'), /earned/iu);
        await assert.rejects(issue('2026-05-31'), /earned/iu);
        await on.elapsed(28 * DAY + HOUR);
        await issue('2026-06-01');
      },
    );
  },
);
