// postgres-suite: postgres-584 (estimate 600 s)
/**
 * SEVERAL-UNITS-1, slice 2b on PostgreSQL: sixty units on one order. The page,
 * the preview, the list, the press and the daily run all bill it whole, each
 * within a bound; what each took is printed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { preparing } from '../helpers/prepared-bills.js';
import { later } from '../helpers/proof-hire-price.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  INVOICE,
  OPEN_STEPS,
  ORDER,
  openOrders,
} from '../helpers/several-units.js';

const UNITS = 60;
const START = '2027-06-01T09:00';

test('sixty units on one order', { timeout: 1_500_000 }, async (t) => {
  await withProofWorld('several-units-sixty', OPEN_STEPS, async (w) => {
    const o = await openOrders(w);
    await w.clock('2027-05-31T09:00');
    const one = await o.ordered(
      ...Array.from(
        { length: UNITS },
        () => [START, later(START, 80)] as const,
      ),
    );
    await o.prices(one.units[0]!.line);
    await w.clock(START);
    for (const unit of one.units) await unit.out();
    await w.clock(later(START, 28));
    /** Sixty times 2,520.00. */
    const WHOLE = '151200.00';
    const timed = async <T>(
      what: string,
      most: number,
      run: () => Promise<T>,
    ) => {
      const from = performance.now();
      const done = await run();
      const took = performance.now() - from;
      t.diagnostic(`${what}: ${(took / 1000).toFixed(1)} s`);
      assert.ok(took < most, `${what} took ${String(took)} ms`);
      return done;
    };
    await t.test('the figure on the page and on the list', async () => {
      for (const due of [false, true]) {
        const charge = await timed(due ? 'list' : 'page', 60_000, () =>
          o.soFar(ORDER, one.id, due),
        );
        assert.ok(charge.status === 'charge', JSON.stringify(charge));
        assert.equal(charge.unbilled, WHOLE);
      }
      assert.match(
        await timed('order page', 60_000, () => w.page(ORDER, one.id)),
        /Not yet billed CAD 151,?200\.00.*Unit 1, M-11: .*Unit 2, M-12: .*Unit 10, M-110: /su,
      );
    });
    await t.test('the preview', async () => {
      const shown = await timed('preview', 60_000, () => o.preview(one.id));
      assert.match(shown, /Total CAD 151,?200\.00/u);
      assert.equal(shown.split('\n').length, UNITS + 1);
    });
    await t.test('the daily run, then a person', async () => {
      const p = await preparing(w);
      try {
        const { scheduleId } = await p.setUp(await p.owner(), ORDER);
        await timed('daily run', 120_000, () => p.run(scheduleId));
        const invoices = await o.invoicesOf(...one.units.map((u) => u.line));
        assert.equal(
          invoices.length,
          1,
          JSON.stringify(await p.itemsOf(scheduleId, one.id)),
        );
        assert.equal((await w.linesOf(INVOICE, invoices[0]!)).length, UNITS);
      } finally {
        await p.close();
      }
      await w.clock(later(START, 56));
      assert.equal(
        await timed('press', 60_000, () => o.generate(one.id)),
        'succeeded',
      );
      const [first] = await o.invoicesOf(one.units[0]!.line);
      assert.equal((await w.linesOf(INVOICE, first!)).length > 0, true);
      assert.equal(
        await timed('issue', 60_000, () =>
          w.issue(INVOICE, first!, later(START, 56).slice(0, 10)),
        ),
        'succeeded',
      );
    });
  });
});
