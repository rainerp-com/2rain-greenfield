// postgres-suite: postgres-130 (estimate 150 s)
/**
 * BILL-AT-CAP-1, review round 2, on PostgreSQL, through the record's page and
 * "Ready to bill": a hire billed above what its time costs after a correction
 * says so everywhere, every day; a short hire back before its agreed end does
 * not keep the record's other price rule from being billed; and a correction
 * while the first bill is a draft leaves its period to be billed.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

const NS = 'northstar.app:';
const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['hour', 'day', 'week', 'fourWeek'],
  prices: PRICES,
} as const;
/** Charged until the agreed end, with a delivery due when it is back. */
const SHORT = {
  ...HIRES,
  local: 'custom_short_hires',
  label: 'Short hires',
  tools: 'Saws',
  rule: 'Short rates',
  early: 'agreedEnd',
  fee: 'Delivery',
} as const;
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * DAY + 4 * HOUR;
const tooMuch = (amount: string) =>
  `Billed ${amount} more than the time costs so far; it is taken off the next bills, or credit it. After a credit, bill that part by hand: the next bills still take it off.`;

test(
  'BILL-AT-CAP-1: too much billed is said, a short hire is reviewed, a withdrawn draft gives its period back',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'bill-at-cap-over',
      [HIRES, SHORT],
      false,
      async ({ app, pool, world, hire, review }) => {
        const price = async (
          type: typeof HIRES | typeof SHORT,
          plan: string,
          amounts: readonly string[],
        ) => {
          const on = await hire(type, AGREED, 2);
          const form = controls(
            await on.get(true),
            'name="priceAmount0"',
            `name="pricePlan" value="${plan}"`,
          );
          const shown = await on.post({
            ...form,
            ...Object.fromEntries(
              amounts.map((amount, k) => [`priceAmount${String(k)}`, amount]),
            ),
            priceFrom: '2026-01-01',
          });
          const done = await on.post(controls(shown.html, 'confirmationGrant'));
          assert.equal(done.status, 303, words(done.html));
        };
        void review;
        await price(HIRES, HIRES.rule, PRICES);
        await price(SHORT, SHORT.rule, PRICES);
        await price(SHORT, SHORT.fee, ['50']);
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const { headers, readyUrl, read, section, standing } = readyPages(
          { app, pool },
          HIRES.local,
        );
        type Hire = Awaited<ReturnType<typeof hire>>;
        const cents = async (on: Hire) =>
          (await standing(on)).map((l) => l.cents);
        /** The row of the group, as a person reads it. */
        const group = async (on: Hire) =>
          [
            ...section(
              await read(readyUrl()),
              'Billed too much so far',
            ).matchAll(/<tr>[\s\S]*?<\/tr>/gu),
          ]
            .map((m) => m[0])
            .find((row) => row.includes(on.recordId));

        await t.test(
          'the hand-over corrected after the bill: the page, the review and the list say how much, until it is gone',
          async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null);
            await on.elapsed(REACHED);
            await on.generate();
            const [line] = await standing(on);
            await books.issue(line!, '2026-05-19', '1000');
            assert.equal(await group(on), undefined);
            // It went out nine days later than was recorded.
            await on.correct({ start: 9 * DAY });
            for (const [after, amount] of [
              [16 * DAY, '600.00'],
              [17 * DAY, '500.00'],
              // The 28 days from the hand-over run past this period's end.
              [23 * DAY, '200.00'],
              [24 * DAY, '100.00'],
            ] as const) {
              await on.elapsed(after);
              const page = words(await on.get());
              assert.ok(
                page.includes(tooMuch(amount)),
                `the record page is silent about ${amount}: ${page.slice(-2500)}`,
              );
              assert.doesNotMatch(page, /can be billed from then/u);
              const row = words((await group(on)) ?? '');
              assert.ok(
                row.includes(tooMuch(amount)) && row.includes('CAD 1,000.00'),
                `the list is silent about ${amount}: ${row}`,
              );
              const shown = await on.generate();
              assert.ok(
                shown.includes('Nothing new to charge.') &&
                  shown.includes(tooMuch(amount)),
                `the review is silent about ${amount}: ${shown.slice(-900)}`,
              );
              assert.deepEqual(await cents(on), ['100000']);
            }
            // A person who may read the prices but not the invoices.
            const permission = `${NS}permission.custom_hire_invoice_read`;
            const taken = await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
              [permission],
            );
            assert.ok(taken.rowCount, 'nobody held ' + permission);
            try {
              const page = words(await on.get());
              assert.match(
                page,
                /Billed too much so far More is billed than the time costs so far\. Ask somebody who may see the amounts/u,
                'a person who may not see amounts is told nothing',
              );
              assert.doesNotMatch(page, /100\.00|1,?000\.00/u);
              const answer = await fetch(readyUrl(), { headers });
              const list = await answer.text();
              assert.equal(answer.status, 403);
              assert.ok(
                list.includes(on.recordId) &&
                  words(list).includes('More is billed than the time costs'),
              );
              assert.doesNotMatch(words(list), /100\.00|1,?000\.00/u);
            } finally {
              await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
                [permission],
              );
            }
            // Its own 28 days reach their price: caught up, and nothing new.
            await on.elapsed(9 * DAY + REACHED);
            assert.doesNotMatch(words(await on.get()), /more than the time/u);
            assert.equal(await group(on), undefined);
            await on.generate();
            assert.deepEqual(await cents(on), ['100000']);
          },
        );

        await t.test(
          'billed early, back before the agreed end: its delivery is billed all the same',
          async () => {
            const on = await hire(SHORT, AGREED, 21);
            const back = await on.out(null, 21, HOUR / 6);
            await on.elapsed(REACHED + HOUR);
            await on.generate();
            const [line] = await standing(on);
            await books.issue(line!, '2026-05-19', '1000');
            // Every press until nothing is due, as the list presses.
            await on.generate();
            await back(18 * DAY);
            await on.elapsed(18 * DAY + HOUR);
            const page = words(await on.get());
            assert.doesNotMatch(
              page,
              /could not be worked out|No figure can be shown/u,
              'a short hire that came back cannot be billed',
            );
            assert.match(page, /Not yet billed CAD 50\.00/u);
            await on.generate();
            assert.deepEqual((await cents(on)).sort(), ['100000', '5000']);
            for (const day of [20, 22]) {
              await on.elapsed(day * DAY);
              assert.match(await on.generate(), /Nothing new to charge\./u);
            }
            assert.deepEqual((await cents(on)).sort(), ['100000', '5000']);
          },
        );

        await t.test(
          'the hand-over corrected while the first bill is a draft: the ended period is billed at the next press',
          async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null, 90, DAY);
            await on.elapsed(29.5 * DAY);
            // One press for the period, one that finds nothing behind it.
            await on.generate();
            await on.generate();
            assert.deepEqual(await cents(on), ['100000']);
            await on.correct({ start: -4 * HOUR });
            await on.elapsed(30 * DAY);
            await on.generate();
            const lines = await standing(on);
            assert.deepEqual(
              lines.map((l) => [l.cents, l.days]),
              [['100000', 28]],
              'an ended period whose draft was withdrawn is not billed',
            );
            assert.match(await on.generate(), /Nothing new to charge\./u);
            assert.deepEqual(await cents(on), ['100000']);
          },
        );
        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true },
    );
  },
);
