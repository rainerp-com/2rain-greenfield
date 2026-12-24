// postgres-suite: postgres-248 (estimate 200 s)
/**
 * BILL-AT-CAP-1 on PostgreSQL, "Ready to bill": the page beside the list of a
 * record type a price rule bills. It names what is due on 25 records at a
 * time, one press makes a draft for each picked record, all or nothing, a
 * refused one is named while the others go through, and pressing twice makes
 * nothing twice. A voided invoice or a removed draft holds its record until
 * somebody bills it again on purpose, and a draft a person changed is left.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  UNITS,
  withHires,
  words,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';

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
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * DAY + 4 * HOUR;
const NS = 'northstar.app:';

test(
  'BILL-AT-CAP-1: ready to bill lists what is due and bills the picked records once each',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'ready-to-bill',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review }) => {
        const priced = await hire(HIRES, AGREED, 2);
        const shown = await review(priced, PRICES);
        const done = await priced.post(
          controls(shown.html, 'confirmationGrant'),
        );
        assert.equal(done.status, 303, words(done.html));
        // The rule on Unit orders is priced the same.
        const unit = await hire(UNITS, AGREED, 2);
        const prices = await review(unit, PRICES);
        assert.equal(
          (await unit.post(controls(prices.html, 'confirmationGrant'))).status,
          303,
        );
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        type Hire = Awaited<ReturnType<typeof hire>>;

        const {
          headers,
          listUrl,
          readyUrl,
          pages,
          section,
          rowOf,
          press,
          standing,
        } = readyPages({ app, pool }, HIRES.local);
        const cents = async (on: Hire) =>
          (await standing(on)).map((l) => l.cents);
        const out = async () => {
          const on = await hire(HIRES, AGREED, 90);
          await on.out(null);
          return on;
        };

        await t.test(
          'the list links to it; what is due is named with its amount, reason and moment',
          async () => {
            const on = await out();
            await on.elapsed(15 * DAY);
            const list = await (await fetch(listUrl, { headers })).text();
            assert.match(list, />Ready to bill<\/a>/u);
            assert.equal(await rowOf(on), null, 'nothing is due yet');
            await on.elapsed(REACHED);
            const row = await rowOf(on);
            assert.equal(row?.title, 'Due now');
            assert.match(
              row.says,
              /Hire Standard customer CAD 1,000\.00 Whole 28 days, 4 May to 1 Jun: the 28-day price was reached on 19 May\..* 19 May, 13:00/u,
            );
            assert.match(words(row.html), /Nothing is issued or sent\./u);
          },
        );

        await t.test(
          'two picked, one of them changed since: it is named, the other is billed, twice pressed bills once',
          async () => {
            const [good, stale] = [await out(), await out()];
            await good.elapsed(REACHED);
            const key = crypto.randomUUID();
            const picked = {
              [good.recordId]: '1000.00',
              [stale.recordId]: '900.00',
            };
            const said = await press(picked, { key });
            assert.match(
              said,
              /Hire : draft invoice of CAD 1,000\.00 made\..*Hire : not billed\. The amount is CAD 1,000\.00 now\. Look at it again\./u,
            );
            assert.deepEqual(await cents(good), ['100000']);
            assert.deepEqual(await cents(stale), []);
            for (const again of [key, crypto.randomUUID()])
              assert.match(
                await press(picked, { key: again }),
                /not billed\. Nothing is due on it any more: it was billed already\./u,
              );
            assert.deepEqual(
              await cents(good),
              ['100000'],
              'the list bills a record twice',
            );
            // Two people, each with a page of their own, at the same moment.
            await Promise.all([
              press({ [stale.recordId]: '1000.00' }),
              press({ [stale.recordId]: '1000.00' }),
            ]);
            assert.deepEqual(
              await cents(stale),
              ['100000'],
              'the list bills a record twice',
            );
          },
        );

        await t.test(
          'two periods behind: one press, one invoice, all of it',
          async () => {
            const on = await out();
            await on.elapsed(44 * DAY);
            assert.match((await rowOf(on))!.says, /CAD 2,000\.00/u);
            assert.match(
              await press({ [on.recordId]: '2000.00' }),
              /draft invoice of CAD 2,000\.00 made/u,
            );
            const lines = await standing(on);
            assert.deepEqual(
              lines.map((l) => [l.cents, l.days]),
              [
                ['100000', 28],
                ['100000', 28],
              ],
            );
            assert.equal(new Set(lines.map((l) => l.invoice)).size, 1);
            assert.equal(await rowOf(on), null);
          },
        );

        await t.test(
          'a voided invoice holds its record until it is billed again on purpose',
          async () => {
            const on = await out();
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            const [line] = await standing(on);
            await books.issue(line!, '2026-05-19', '1000');
            await books.voidInvoice(line!.invoice);
            const row = await rowOf(on);
            assert.equal(row?.title, 'Held', 'a voided invoice is offered');
            assert.match(row.says, /Invoice HI-\d+ was voided on \d+ \w+/u);
            assert.doesNotMatch(
              section(row.html, 'Due now'),
              new RegExp(on.recordId, 'u'),
            );
            // Picked all the same, by a page made up: refused by its reason.
            assert.match(
              await press({ [on.recordId]: '1000.00' }),
              /not billed\. Invoice HI-\d+ was voided/u,
            );
            assert.deepEqual(await cents(on), [], 'a held record is billed');
            await press({ [on.recordId]: '1000.00' }, { again: true });
            assert.deepEqual(await cents(on), ['100000']);
            assert.equal(await rowOf(on), null);
            // The next period is offered like any other: the hold is over.
            const [again] = await standing(on);
            await books.issue(again!, '2026-05-19', '1000');
            await on.elapsed(44 * DAY);
            assert.equal((await rowOf(on))?.title, 'Due now');
          },
        );

        await t.test(
          'a draft that went out of date is due again, and the row names it',
          async () => {
            const on = await hire(HIRES, AGREED, 90);
            const back = await on.out(null);
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            await back(30 * DAY);
            const row = await rowOf(on);
            assert.equal(row?.title, 'Due now');
            assert.match(
              row.says,
              /CAD 1,200\.00 .*A draft invoice of CAD 1,000\.00 made on \d+ \w+ stands already; what is out of date on it is replaced\./u,
            );
            await press({ [on.recordId]: '1200.00' });
            const lines = await standing(on);
            assert.deepEqual(
              lines.map((l) => l.cents),
              ['100000', '20000'],
            );
            assert.equal(new Set(lines.map((l) => l.invoice)).size, 1);
          },
        );

        await t.test('a removed draft holds its record too', async () => {
          const on = await out();
          await on.elapsed(REACHED);
          await press({ [on.recordId]: '1000.00' });
          const [line] = await standing(on);
          // A draft can be removed once its lines are.
          await books.invoke(HIRE_INVOICE + '_lines_archive', {
            recordId: line!.line,
            expectedRevision: await books.revision(
              HIRE_INVOICE + '_lines',
              line!.line,
            ),
          });
          await books.invoke(HIRE_INVOICE + '_archive', {
            recordId: line!.invoice,
            expectedRevision: await books.revision(HIRE_INVOICE, line!.invoice),
          });
          const row = await rowOf(on);
          assert.equal(row?.title, 'Held');
          assert.match(row.says, /Its draft invoice was removed/u);
          await press({ [on.recordId]: '1000.00' }, { again: true });
          assert.deepEqual(await cents(on), ['100000']);
        });

        await t.test(
          'a draft a person changed is neither refreshed nor added to',
          async () => {
            const on = await out();
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            const before = await standing(on);
            await books.date(before[0]!.invoice, '2026-05-19');
            await on.elapsed(44 * DAY);
            const row = await rowOf(on);
            assert.equal(row?.title, 'Not billed from here');
            assert.match(row.says, /A person changed its draft invoice/u);
            for (const again of [false, true])
              assert.match(
                await press({ [on.recordId]: '1000.00' }, { again }),
                /not billed\. A person changed its draft invoice/u,
              );
            assert.deepEqual(
              await standing(on),
              before,
              'a draft a person changed is written over',
            );
          },
        );

        await t.test(
          'INVOICE-WORDS-1: corrected words are no change of a draft: the list bills on, and keeps them',
          async () => {
            const on = await out();
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            const [line] = await standing(on);
            const edit = async (patch: Record<string, string>) =>
              books.invoke(HIRE_INVOICE + '_lines_update', {
                recordId: line!.line,
                expectedRevision: await books.revision(
                  HIRE_INVOICE + '_lines',
                  line!.line,
                ),
                patch: Object.fromEntries(
                  Object.entries(patch).map(([k, v]) => [
                    `${NS}field.${HIRE_INVOICE}_lines_${k}`,
                    v,
                  ]),
                ),
              });
            await edit({ item: 'Hire of the first four weeks' });
            await on.elapsed(44 * DAY);
            const row = await rowOf(on);
            assert.equal(row?.title, 'Due now');
            const due = /CAD ([\d,.]+\d)/u.exec(row.says)![1]!;
            await press({ [on.recordId]: due.replaceAll(',', '') });
            const after = await standing(on);
            assert.equal(after.length, 2);
            assert.ok(after.some((l) => l.line === line!.line));
            // An amount changed by hand still is one.
            await edit({ amount: '1' });
            assert.equal((await rowOf(on))?.title, 'Not billed from here');
          },
        );

        await t.test(
          'INVOICE-WORDS-1: the list says which typed words its press could not keep',
          async () => {
            const on = await hire(HIRES, AGREED, 90);
            const back = await on.out(null);
            await on.elapsed(REACHED);
            await press({ [on.recordId]: '1000.00' });
            const [line] = await standing(on);
            await books.invoke(HIRE_INVOICE + '_lines_update', {
              recordId: line!.line,
              expectedRevision: await books.revision(
                HIRE_INVOICE + '_lines',
                line!.line,
              ),
              patch: {
                [`${NS}field.${HIRE_INVOICE}_lines_item`]: 'Four weeks',
              },
            });
            await back(30 * DAY);
            const row = await rowOf(on);
            assert.equal(row?.title, 'Due now');
            assert.match(
              await press({ [on.recordId]: '1200.00' }),
              /draft invoice of CAD 1,200\.00 made\. Words typed on the draft were not kept, because their lines were drafted anew from what is billed now: “Four weeks”\. Read the new words, and type yours again if they still fit\./u,
            );
          },
        );

        await t.test(
          'INVOICE-WORDS-1: another quantity and the next period in one press: the list quotes the words that went',
          async () => {
            const units = readyPages({ app, pool }, UNITS.local);
            // Four weeks of two units corrected to other words, then a unit more.
            const on = await hire(UNITS, AGREED, 90);
            await on.elapsed(REACHED);
            assert.match(
              await units.press({ [on.recordId]: '2000.00' }),
              /draft invoice of CAD 2,000\.00 made\./u,
            );
            const [line] = await units.standing(on);
            await books.invoke(HIRE_INVOICE + '_lines_update', {
              recordId: line!.line,
              expectedRevision: await books.revision(
                HIRE_INVOICE + '_lines',
                line!.line,
              ),
              patch: {
                [`${NS}field.${HIRE_INVOICE}_lines_item`]:
                  'First four weeks, tower 3',
              },
            });
            await books.invoke(UNITS.local + '_update', {
              recordId: on.recordId,
              expectedRevision: await books.revision(UNITS.local, on.recordId),
              patch: { [`${NS}field.${UNITS.local}_units`]: '3' },
            });
            await on.elapsed(44 * DAY);
            const { says } = (await units.rowOf(on))!;
            const due = /CAD ([\d,.]+\d)/u.exec(says)![1]!;
            const answer = await units.press({
              [on.recordId]: due.replaceAll(',', ''),
            });
            assert.ok(
              answer.includes('Words typed on the draft were not kept') &&
                answer.includes('“First four weeks, tower 3”'),
              'the list does not say which typed words went',
            );
          },
        );

        await t.test(
          'who may not generate sees no press, and none is taken',
          async () => {
            const on = await out();
            await on.elapsed(REACHED);
            const permission = `${NS}permission.custom_hires_billing_generate`;
            const taken = await pool.query(
              'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL',
              [permission],
            );
            assert.ok(taken.rowCount, 'nobody held ' + permission);
            try {
              const row = await rowOf(on);
              assert.equal(row?.title, 'Due now');
              assert.doesNotMatch(row.html, /name="billPress"/u);
              assert.match(
                words(row.html),
                /You may see these charges but not generate them\./u,
              );
              const answer = await fetch(readyUrl(), {
                method: 'POST',
                headers: { ...headers, origin: readyUrl().origin },
                body: new URLSearchParams({
                  billPress: 'pick',
                  billKey: crypto.randomUUID(),
                  ['bill_' + on.recordId]: '1000.00',
                }),
              });
              assert.equal(answer.status, 403);
              assert.deepEqual(await cents(on), []);
            } finally {
              await pool.query(
                'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
                [permission],
              );
            }
          },
        );

        await t.test(
          'more than 25 records: each page says what it looked at and what is left',
          async () => {
            for (let k = 0; k < 20; k++) await hire(HIRES, AGREED, 90);
            const all = await pages();
            assert.ok(all.length > 1);
            const total = Number(
              /looked at records 1 to 25 of (\d+)\./u.exec(words(all[0]!))![1],
            );
            assert.match(
              words(all[0]!),
              new RegExp(`${String(total - 25)} not looked at yet`, 'u'),
            );
            assert.match(
              words(all.at(-1)!),
              new RegExp(`to ${String(total)} of ${String(total)}\\.`, 'u'),
            );
          },
        );
        t.diagnostic(await databaseSize(pool));
      },
      {
        onTestClock: true,
        unitRates: {
          schedule: 'days28Reached',
          unit: 'hour',
          also: ['day', 'week', 'fourWeek'],
        },
      },
    );
  },
);
