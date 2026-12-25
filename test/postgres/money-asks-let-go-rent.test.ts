// postgres-suite: postgres-486 (estimate 200 s)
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
import {
  controls,
  DAY,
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
  withHires('money-asks-let-go-rent', [HIRES], false, async (hires) => {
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
    const second = (await ready.standing(on)).find((l) => l.cents === '6000')!;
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

    // Shorter, and nothing else was invoiced: no credit is asked for.
    const short = await waived('Shorter');
    await back(short.on, '2026-05-09T10:00');
    const page = words(await short.on.get());
    assert.doesNotMatch(page, /give a credit|credit it/iu);
    await billAgain(world, HIRE_INVOICE, short.line.invoice);
    await short.on.generate();
    assert.deepEqual(await cents(short.on), ['15000', '21000']);
  }),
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
