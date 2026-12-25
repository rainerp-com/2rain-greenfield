// postgres-suite: postgres-188 (estimate 382 s)
/**
 * REPEAT-BILL-1 on PostgreSQL, "Ready to check": the page beside the invoice list,
 * as a person reads and presses it. Every prepared draft with customer, period,
 * amount and why now; some ticked, one review with the total, one yes; each issued
 * once. Hires, tools and units are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import { preparing } from '../helpers/prepared-bills.js';
import {
  controls,
  databaseSize,
  HOUR,
  UNITS,
  withHires,
  words,
} from '../helpers/rate-hires.js';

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
const since = (day: string) =>
  Date.parse(day) - Date.parse('2026-01-01') + 10 * HOUR;

test(
  'REPEAT-BILL-1: a person checks the prepared drafts and issues several with one yes',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'ready-to-check',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review, customer }) => {
        for (const [on, amounts] of [
          [await hire(HIRES, '2026-05-04T10:00', 2), PRICES],
          [await hire(UNITS, '2026-01-01T00:00', 2), ['250']],
        ] as const) {
          const shown = await review(on, amounts);
          assert.equal(
            (await on.post(controls(shown.html, 'confirmationGrant'))).status,
            303,
          );
        }
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const p = await preparing({ app, pool });
        const listUrl = new URL('/', app.baseUrl);
        listUrl.searchParams.set(
          'surface',
          `${NS}surface.${HIRE_INVOICE}_list`,
        );
        listUrl.searchParams.set(
          `${NS}parameter.${HIRE_INVOICE}_list_legal_entity_scope`,
          COMPANY,
        );
        const url = new URL(listUrl);
        url.searchParams.set('check', '1');
        const headers = { cookie: 'northstar-demo-actor=manager' };
        const get = async (at = url) => {
          const answer = await fetch(at, { headers });
          const html = await answer.text();
          assert.equal(answer.status, 200, words(html).slice(-1200));
          return html;
        };
        const post = async (values: Record<string, string>) => {
          const answer = await fetch(url, {
            method: 'POST',
            redirect: 'manual',
            headers: { ...headers, origin: url.origin },
            body: new URLSearchParams(values),
          });
          return { status: answer.status, html: await answer.text() };
        };
        /** Whether it stands in the books: only an issued one has a number. */
        const issued = async (invoice: string) =>
          Boolean(
            (await world.read(HIRE_INVOICE, invoice)).values[
              `${NS}field.${HIRE_INVOICE}_number`
            ],
          );
        const journals = async () =>
          Number(
            (
              await pool.query(
                'SELECT count(*) AS n FROM platform.ledger_entries',
              )
            ).rows[0].n,
          );
        try {
          await t.test(
            'it is offered on the list, and says that nobody has switched it on',
            async () => {
              assert.match(await get(listUrl), />Ready to check<\/a>/u);
              const html = words(await get());
              assert.match(html, /No prepared draft is waiting\./u);
              assert.match(html, /No owner has switched it on yet/u);
            },
          );
          const ann = await p.owner();
          const { scheduleId } = await p.setUp(ann, UNITS.local);
          const [one, two, three] = [
            await hire(UNITS, '2026-01-01T00:00', 181),
            await hire(UNITS, '2026-01-01T00:00', 181),
            await hire(UNITS, '2026-01-01T00:00', 181),
          ];
          await one.elapsed(since('2026-02-01'));
          await p.run(scheduleId);
          const invoiceOf = async (on: typeof one) =>
            (await p.standing(on.recordId))[0]!;
          const [a, b, c] = [
            await invoiceOf(one),
            await invoiceOf(two),
            await invoiceOf(three),
          ];

          await t.test(
            'each draft says for whom, which period, how much, why now, by the system and for which rule',
            async () => {
              const html = await get();
              const row = [...html.matchAll(/<tr>[\s\S]*?<\/tr>/gu)]
                .map((m) => m[0])
                .find((r) => r.includes(a.invoice));
              assert.ok(row, words(html));
              const said = words(row);
              assert.match(said, /Standard customer/u);
              assert.match(said, /1 Jan to 1 Feb/u);
              assert.match(said, /CAD 250\.00/u);
              assert.match(said, /Its period ended on 1 Feb\./u);
              assert.match(
                said,
                /Prepared by the system on .* for price rule “Unit rates”, in the name of Owner\./u,
              );
              assert.match(words(html), /All rows here: CAD 1,000\.00/u);
              assert.match(
                words(html),
                /in the name of Owner, with that person’s rights/u,
              );
              assert.equal(await journals(), 0, 'a draft is in the books');
            },
          );

          const tick = (...lines: { invoice: string }[]) =>
            Object.fromEntries(lines.map((l) => ['check_' + l.invoice, '1']));
          await t.test(
            'two ticked: one review with both and the total; nothing is issued before the yes',
            async () => {
              const shown = await post({
                checkPress: 'review',
                ...tick(a, b),
              });
              assert.equal(shown.status, 200, words(shown.html));
              const said = words(shown.html);
              assert.match(said, /Issue 2 invoices/u);
              assert.match(said, /CAD 2 CAD 500\.00/u);
              assert.equal((said.match(/Total CAD 250/gu) ?? []).length, 2);
              assert.equal(await issued(a.invoice), false);
              assert.equal(await journals(), 0, 'issued before the yes');
              const form = {
                ...controls(shown.html, 'checkKey'),
                checkPress: 'issue',
              };
              // One of them changes between the look and the yes.
              await books.date(b.invoice, '2026-01-31');
              const done = await post(form);
              const outcome = words(done.html);
              assert.match(
                outcome,
                /Standard customer : issued as HI-\d+\. It was not sent\./u,
              );
              assert.match(
                outcome,
                /Standard customer : not issued\. (?:It changed since|The review)/u,
              );
              assert.equal(await issued(a.invoice), true);
              assert.equal(
                await issued(b.invoice),
                false,
                'an invoice is issued with figures nobody saw',
              );
              assert.match(
                outcome,
                /Issued: 1, CAD 250\.00\. You had checked 2, CAD 500\.00\./u,
              );
              assert.equal(await journals(), 1);
              // The same press again, and a second person with the same page.
              await Promise.all([post(form), post(form)]);
              assert.equal(await journals(), 1, 'an invoice is issued twice');
              assert.doesNotMatch(await get(), new RegExp(a.invoice, 'u'));
            },
          );

          await t.test(
            'two people issue the same draft at once: it is in the books once',
            async () => {
              const pages = await Promise.all(
                [0, 1].map(() => post({ checkPress: 'review', ...tick(c) })),
              );
              await Promise.all(
                pages.map((page) =>
                  post({
                    ...controls(page.html, 'checkKey'),
                    checkPress: 'issue',
                  }),
                ),
              );
              assert.equal(await issued(c.invoice), true);
              assert.equal(await journals(), 2, 'an invoice is issued twice');
            },
          );

          await t.test(
            'a person prepares what is due: one draft for each period, once, whoever presses again',
            async () => {
              const on = await hire(UNITS, '2026-01-01T00:00', 181);
              await on.elapsed(since('2026-04-01'));
              const page = await get();
              assert.match(words(page), /Prepare what is due/u);
              const press = {
                checkPress: 'prepare',
                checkKey: /name="checkKey" value="([^"]+)"/u.exec(page)![1]!,
              };
              const [first] = await Promise.all([post(press), post(press)]);
              assert.equal(first.status, 200, words(first.html).slice(-900));
              const lines = await p.standing(on.recordId);
              assert.deepEqual(
                lines.map((l) => [l.from, l.to, l.cents, l.run]),
                [
                  ['2026-01-01', '2026-02-01', '25000', false],
                  ['2026-02-01', '2026-03-01', '25000', false],
                  ['2026-03-01', '2026-04-01', '25000', false],
                ],
                'a press prepares a period twice, or not at all',
              );
              assert.equal(new Set(lines.map((l) => l.invoice)).size, 3);
              assert.match(
                words(await get()),
                /when .* pressed “Prepare what is due”/u,
              );
              // The first is given a day the books refuse: the later ones wait.
              const dated = await post({
                checkPress: 'date',
                checkDate: '2026-01-15',
                ...tick(lines[0]!),
              });
              assert.match(words(dated.html), /dated 2026-01-15/u);
              const shown = await post({
                checkPress: 'review',
                ...tick(...lines),
              });
              assert.match(words(shown.html), /Dated 2026-01-15\./u);
              const before = await journals();
              const done = words(
                (
                  await post({
                    ...controls(shown.html, 'checkKey'),
                    checkPress: 'issue',
                  })
                ).html,
              );
              assert.match(done, /has not been earned by the date/u);
              assert.match(
                done,
                /An earlier period of the same record was not issued/u,
              );
              assert.equal(await journals(), before);
            },
          );

          await t.test(
            'two months of one record and one of another customer: one yes, three entries, the total that was read',
            async () => {
              const [two, other] = [
                await hire(UNITS, '2026-01-01T00:00', 181),
                await hire(
                  UNITS,
                  '2026-01-01T00:00',
                  181,
                  await customer('Second customer'),
                ),
              ];
              await other.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              await two.elapsed(since('2026-03-01'));
              const [january] = await p.standing(other.recordId);
              await p.run(scheduleId);
              const both = await p.standing(two.recordId);
              assert.equal(both.length, 2);
              const three = [both[1]!, january!, both[0]!];
              const shown = await post({
                checkPress: 'review',
                ...tick(...three),
              });
              assert.match(words(shown.html), /CAD 3 CAD 750\.00/u);
              const before = await journals();
              const done = words(
                (
                  await post({
                    ...controls(shown.html, 'checkKey'),
                    checkPress: 'issue',
                  })
                ).html,
              );
              assert.match(
                done,
                /Issued: 3, CAD 750\.00\. You had checked 3, CAD 750\.00\./u,
              );
              assert.equal((done.match(/issued as HI-\d+/gu) ?? []).length, 3);
              assert.match(done, /Second customer : issued as HI-\d+/u);
              for (const { invoice } of three)
                assert.equal(await issued(invoice), true);
              assert.equal(await journals(), before + 3);
            },
          );

          await t.test(
            'one of two refused by the books: the other is issued, and both results are said',
            async () => {
              const [good, bad] = [
                await hire(UNITS, '2026-01-01T00:00', 181),
                await hire(
                  UNITS,
                  '2026-01-01T00:00',
                  181,
                  await customer('Third customer'),
                ),
              ];
              await good.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              const [a1, b1] = [await invoiceOf(good), await invoiceOf(bad)];
              await post({
                checkPress: 'date',
                checkDate: '2026-01-15',
                ...tick(b1),
              });
              const shown = await post({
                checkPress: 'review',
                ...tick(a1, b1),
              });
              const before = await journals();
              const done = words(
                (
                  await post({
                    ...controls(shown.html, 'checkKey'),
                    checkPress: 'issue',
                  })
                ).html,
              );
              assert.match(done, /Standard customer : issued as HI-\d+/u);
              assert.match(
                done,
                /Third customer : not issued\. .*earned by the date/u,
              );
              assert.match(
                done,
                /Issued: 1, CAD 250\.00\. You had checked 2, CAD 500\.00\./u,
              );
              assert.deepEqual(
                [await issued(a1.invoice), await issued(b1.invoice)],
                [true, false],
              );
              assert.equal(await journals(), before + 1);
            },
          );

          await t.test(
            'an earlier month that cannot be reviewed holds back the later one of its record',
            async () => {
              const on = await hire(UNITS, '2026-01-01T00:00', 181);
              await on.elapsed(since('2026-03-01'));
              await p.run(scheduleId);
              const [january, february] = await p.standing(on.recordId);
              const undated = await world.invoke(`${HIRE_INVOICE}_update`, {
                recordId: january!.invoice,
                expectedRevision: (
                  await world.read(HIRE_INVOICE, january!.invoice)
                ).revision,
                patch: { [`${NS}field.${HIRE_INVOICE}_document_date`]: null },
              });
              assert.equal(undated.outcome, 'succeeded');
              const shown = words(
                (
                  await post({
                    checkPress: 'review',
                    ...tick(february!, january!),
                  })
                ).html,
              );
              assert.doesNotMatch(
                shown,
                /Issue this invoice/u,
                'a later month goes before one that was left out',
              );
              assert.match(
                shown,
                /cannot be issued now\. An earlier period of the same record was not issued/u,
              );
            },
          );

          await t.test(
            'a draft whose record changed since is said to be out of date and cannot be ticked; corrected words are no change',
            async () => {
              const on = await hire(UNITS, '2026-01-01T00:00', 181);
              await on.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              const made = await invoiceOf(on);
              const rowOf = async () => {
                const row = [...(await get()).matchAll(/<tr>[\s\S]*?<\/tr>/gu)]
                  .map((m) => m[0])
                  .find((r) => r.includes(made.invoice));
                assert.ok(row, 'the draft is not on the list');
                return { row, said: words(row) };
              };
              const line = `${HIRE_INVOICE}_lines`;
              const worded = await world.invoke(`${line}_update`, {
                recordId: made.line,
                expectedRevision: (await world.read(line, made.line)).revision,
                patch: { [`${NS}field.${line}_item`]: 'Our own words' },
              });
              assert.equal(worded.outcome, 'succeeded', JSON.stringify(worded));
              const before = await rowOf();
              assert.match(before.row, /type="checkbox"/u);
              assert.doesNotMatch(before.said, /changed/u);
              // It begins in March now: January is not owed any more.
              await on.startAt('2026-03-01T00:00');
              const after = await rowOf();
              assert.match(after.said, /cannot be issued as it is/u);
              assert.doesNotMatch(
                after.row,
                /type="checkbox"/u,
                'a draft that is out of date can be ticked',
              );
            },
          );

          await t.test(
            'only records that could not be prepared: the page says how many, and never that nothing was due',
            async () => {
              const on = await hire(UNITS, '2026-01-01T00:00', 181);
              await on.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              const { invoice, line } = await invoiceOf(on);
              await books.issue({ invoice, line }, '2026-02-01', '250');
              await books.voidInvoice(invoice);
              const said = words(
                (
                  await post({
                    checkPress: 'prepare',
                    checkKey: crypto.randomUUID(),
                  })
                ).html,
              );
              assert.match(said, /[1-9]\d* records? could not be prepared/u);
              assert.match(said, /was voided on .* not billed again since/u);
              assert.doesNotMatch(said, /Nothing was due/u);
            },
          );

          await t.test(
            'nothing ticked, a made up field, another company',
            async () => {
              assert.equal(await p.linesAs(ann, UNITS.local), 'done');
              assert.equal(
                await p.linesAs(await p.stranger(), UNITS.local),
                'insufficient_privilege',
                'somebody without the prices reads the prepared drafts',
              );
              assert.match(
                words((await post({ checkPress: 'review' })).html),
                /Tick the invoices to issue first/u,
              );
              // "Go on with the next records", from after the last record of the last type.
              const goOn = await post({
                checkPress: 'prepare',
                checkKey: crypto.randomUUID(),
                checkAfter: '1:ffffffff-ffff-4fff-bfff-ffffffffffff',
              });
              assert.match(
                words(goOn.html),
                /Nothing was due that is not billed already/u,
              );
              assert.equal(
                (await post({ checkPress: 'review', other: '1' })).status,
                422,
              );
              const elsewhere = new URL(url);
              elsewhere.searchParams.set(
                `${NS}parameter.${HIRE_INVOICE}_list_legal_entity_scope`,
                '00000000-0000-4000-8000-000000000001',
              );
              const answer = await fetch(elsewhere, { headers });
              assert.doesNotMatch(
                await answer.text(),
                new RegExp(b.invoice, 'u'),
              );
            },
          );
          t.diagnostic(await databaseSize(pool));
        } finally {
          await p.close();
        }
      },
      {
        onTestClock: true,
        unitRates: { unit: 'eachMonth', also: [], schedule: 'month' },
        prepared: [HIRES.local, UNITS.local],
      },
    );
  },
);
