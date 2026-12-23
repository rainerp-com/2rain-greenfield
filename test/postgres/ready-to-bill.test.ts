// postgres-suite: postgres-224 (estimate 200 s)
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

import { COMPANY } from '../agent/agent-world.js';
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
  withHires,
  words,
} from '../helpers/rate-hires.js';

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
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        type Hire = Awaited<ReturnType<typeof hire>>;

        const headers = { cookie: 'northstar-demo-actor=manager' };
        const listUrl = new URL('/', app.baseUrl);
        listUrl.searchParams.set('surface', `${NS}surface.custom_hires_list`);
        listUrl.searchParams.set(
          `${NS}parameter.custom_hires_list_legal_entity_scope`,
          COMPANY,
        );
        const readyUrl = (page = 1) => {
          const url = new URL(listUrl);
          url.searchParams.set('ready', '1');
          url.searchParams.set('page', String(page));
          return url;
        };
        /** Every page, as a person goes through them. */
        const pages = async () => {
          const found: string[] = [];
          for (let page = 1; ; page++) {
            const answer = await fetch(readyUrl(page), { headers });
            const html = await answer.text();
            assert.equal(answer.status, 200, words(html).slice(-1200));
            found.push(html);
            if (!html.includes('Look at the next records')) return found;
          }
        };
        const section = (html: string, title: string) =>
          new RegExp(
            `<section class="panel" aria-label="${title}">[\\s\\S]*?</section>`,
            'u',
          ).exec(html)?.[0] ?? '';
        /** Where a record stands, and the row's words. */
        const rowOf = async (on: Hire) => {
          for (const [k, html] of (await pages()).entries())
            for (const title of ['Due now', 'Held', 'Not billed from here']) {
              const row = [
                ...section(html, title).matchAll(/<tr>[\s\S]*?<\/tr>/gu),
              ]
                .map((m) => m[0])
                .find((r) => r.includes(on.recordId));
              if (row) return { title, says: words(row), html, page: k + 1 };
            }
          return null;
        };
        const press = async (
          picked: Readonly<Record<string, string>>,
          { again = false, key }: { again?: boolean; key?: string } = {},
        ) => {
          const [html] = await pages();
          const answer = await fetch(readyUrl(), {
            method: 'POST',
            redirect: 'manual',
            headers: { ...headers, origin: readyUrl().origin },
            body: new URLSearchParams({
              billPress: again ? 'again' : 'pick',
              billKey:
                key ??
                /name="billKey" value="([^"]+)"/u.exec(html!)?.[1] ??
                crypto.randomUUID(),
              ...Object.fromEntries(
                Object.entries(picked).map(([id, amount]) => [
                  'bill_' + id,
                  amount,
                ]),
              ),
            }),
          });
          const text = await answer.text();
          assert.equal(answer.status, 200, words(text).slice(-1200));
          return words(section(text, 'What was billed') || text);
        };
        const standing = async (on: Hire) => {
          const { rows } = await pool.query<{ line: string }>(
            'SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE released_at IS NULL',
          );
          const live = new Set(rows.map((row) => row.line));
          return (await on.lines()).filter(({ line }) => live.has(line));
        };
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
              /Hire Standard customer CAD 1,000\.00 Whole 28 days, 4 May to 1 Jun: the 28-day price was reached on 19 May\..* 2026-05-19 19:00 UTC/u,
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
      { onTestClock: true },
    );
  },
);
