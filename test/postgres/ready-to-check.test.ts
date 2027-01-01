// postgres-suite: postgres-269 (estimate 178 s)
/**
 * REPEAT-BILL-1 on PostgreSQL, "Ready to check": the list a company adds for it
 * (TICK-ACT-1), as a person reads and presses it. Every prepared draft with customer, period,
 * amount and why now; some ticked, one review with the total, one yes; each issued
 * once. Hires, tools and units are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import { COMPANY } from '../agent/agent-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { preparing } from '../helpers/prepared-bills.js';
import { readyToCheck } from '../helpers/ready-to-check.js';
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
        const list = readyToCheck(app.baseUrl, HIRE_INVOICE);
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
            'the lists stand in the menu, and say that nobody has switched it on',
            async () => {
              const shown = await list.list();
              assert.match(shown.text, /Ready to check/u);
              assert.doesNotMatch(shown.html, /name="tick_/u);
              assert.match(
                (await list.list('runs')).text,
                /No owner has switched it on yet/u,
              );
              assert.match(shown.text, /Prepare what is due/u);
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
              const shown = await list.list();
              const [row] = list.rowsOf(shown, a.invoice);
              assert.ok(row, shown.text);
              const said = words(row);
              assert.match(said, /Standard customer/u);
              assert.match(said, /1 Jan to 1 Feb/u);
              assert.match(said, /250\.00 CAD/u);
              assert.match(said, /Its period ended on 1 Feb\./u);
              assert.match(
                said,
                /Prepared by the system on .* for price rule “Unit rates”, in the name of Owner\./u,
              );
              assert.match(shown.text, /1,000\.00 CAD/u);
              assert.match((await list.list('runs')).text, /Owner/u);
              assert.equal(await journals(), 0, 'a draft is in the books');
            },
          );

          const idsOf = (...lines: { invoice: string }[]) =>
            lines.map((line) => line.invoice);
          await t.test(
            'two ticked: one review with both and the total; nothing is issued before the yes',
            async () => {
              const shown = await list.tick('Issue', idsOf(a, b));
              assert.equal(shown.status, 200, shown.text);
              assert.match(shown.text, /2 rows, CAD 500\.00/u);
              assert.equal(
                (shown.text.match(/Standard customer: CAD 250\.00/gu) ?? [])
                  .length,
                2,
              );
              assert.equal(await issued(a.invoice), false);
              assert.equal(await journals(), 0, 'issued before the yes');
              const yes = list.yes(shown);
              // One of them changes between the look and the yes.
              await books.date(b.invoice, '2026-01-31');
              const done = await list.send(list.urls.check, yes);
              assert.match(done.text, /Done: 1 row, CAD 250\.00/u);
              assert.match(done.text, /HI-\d+/u, 'its number is not said');
              assert.match(done.text, /Not done .*it changed/u);
              assert.equal(await issued(a.invoice), true);
              assert.equal(
                await issued(b.invoice),
                false,
                'an invoice is issued with figures nobody saw',
              );
              assert.equal(await journals(), 1);
              // The same press again, and a second person with the same page.
              await Promise.all([
                list.send(list.urls.check, yes),
                list.send(list.urls.check, yes),
              ]);
              assert.equal(await journals(), 1, 'an invoice is issued twice');
              assert.doesNotMatch(
                (await list.list()).html,
                new RegExp(a.invoice, 'u'),
              );
            },
          );

          await t.test(
            'two people issue the same draft at once: it is in the books once',
            async () => {
              const pages = await Promise.all(
                [0, 1].map(() => list.tick('Issue', idsOf(c))),
              );
              await Promise.all(
                pages.map((page) => list.send(list.urls.check, list.yes(page))),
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
              const press = await list.preparing();
              const [first] = await Promise.all([
                list.prepare(press),
                list.prepare(press),
              ]);
              assert.equal(first.status, 200, first.text.slice(-900));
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
                (await list.list()).text,
                /when .* pressed “Prepare what is due”/u,
              );
              // The first is given a day the books refuse: the later ones wait.
              const dated = await list.date(idsOf(lines[0]!), '2026-01-15');
              assert.match(dated.text, /Done: 1 row/u);
              const before = await journals();
              // Whatever their order on the page, the oldest goes first.
              const shown = await list.tick('Issue', idsOf(...lines).reverse());
              assert.match(
                shown.text,
                /bills time that is not over on the document date/u,
              );
              assert.equal(
                (
                  shown.text.match(
                    /An earlier row of the same record was not done/gu,
                  ) ?? []
                ).length,
                2,
              );
              assert.doesNotMatch(shown.html, /name="tickKey"/u);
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
              const shown = await list.tick('Issue', idsOf(...three));
              assert.match(shown.text, /3 rows, CAD 750\.00/u);
              const before = await journals();
              const done = await list.send(list.urls.check, list.yes(shown));
              assert.match(done.text, /Done: 3 rows, CAD 750\.00/u);
              assert.equal((done.text.match(/HI-\d+/gu) ?? []).length, 3);
              assert.match(done.text, /Second customer/u);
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
              await list.date(idsOf(b1), '2026-01-15');
              const shown = await list.tick('Issue', idsOf(a1, b1));
              // The review says it already: only the other is in the yes.
              assert.match(
                shown.text,
                /Left out Third customer : A line bills time that is not over on the document date/u,
              );
              assert.match(shown.text, /1 row, CAD 250\.00/u);
              const before = await journals();
              const done = await list.send(list.urls.check, list.yes(shown));
              assert.match(done.text, /Done: 1 row, CAD 250\.00/u);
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
              const shown = await list.tick(
                'Issue',
                idsOf(february!, january!),
              );
              assert.doesNotMatch(
                shown.html,
                /name="tickKey"/u,
                'a later month goes before one that was left out',
              );
              assert.match(
                shown.text,
                /An earlier row of the same record was not done/u,
              );
            },
          );

          await t.test(
            'an earlier month that changed after it was read holds back the later one at the press',
            async () => {
              const on = await hire(UNITS, '2026-01-01T00:00', 181);
              await on.elapsed(since('2026-03-01'));
              await p.run(scheduleId);
              const both = await p.standing(on.recordId);
              const shown = await list.tick('Issue', idsOf(...both));
              assert.match(shown.text, /2 rows, CAD 500\.00/u);
              await books.date(both[0]!.invoice, '2026-02-15');
              const before = await journals();
              const done = await list.send(list.urls.check, list.yes(shown));
              assert.match(done.text, /it changed/u);
              assert.match(
                done.text,
                /An earlier row of the same record was not done/u,
              );
              assert.equal(await journals(), before);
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
                const [row] = list.rowsOf(await list.list(), made.invoice);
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
              const said = (await list.prepare()).text;
              assert.match(said, /[1-9]\d* records? could not be prepared/u);
              assert.match(said, /was voided on .* not billed again since/u);
              assert.doesNotMatch(said, /Nothing was due/u);
            },
          );

          await t.test(
            'without one list, each in turn, no other draft or run',
            async () => {
              const { asked } = await oneListAway({
                admin: pool,
                gateway: app.runtime.queryGateway,
                run: (work) =>
                  app.runtime.entry.run(
                    { headers: { cookie: 'northstar-demo-actor=manager' } },
                    (view) => work(view as never),
                  ),
                company: COMPANY,
                roleKeys: ['local-demo-manager'],
              });
              assert.deepEqual([...asked].sort(), [
                'northstar.prepared:source.daily_runs',
                'northstar.prepared:source.drafts',
                'northstar.prepared:source.not_prepared',
              ]);
            },
          );

          await t.test(
            'nothing ticked, a made up record, another company',
            async () => {
              assert.equal(await p.linesAs(ann, UNITS.local), 'done');
              assert.equal(
                await p.linesAs(await p.stranger(), UNITS.local),
                'insufficient_privilege',
                'somebody without the prices reads the prepared drafts',
              );
              assert.match(
                (await list.send(list.urls.check, { tickButton: 'Issue' }))
                  .text,
                /Tick the rows first/u,
              );
              const invented = await list.send(list.urls.check, {
                tickButton: 'Issue',
                [`tick_${crypto.randomUUID()}`]: '1',
              });
              assert.equal(invented.status, 422);
              assert.match(invented.text, /None of the rows you ticked/u);
              const elsewhere = readyToCheck(app.baseUrl, HIRE_INVOICE, {
                company: '00000000-0000-4000-8000-000000000001',
              });
              assert.doesNotMatch(
                (await elsewhere.send(elsewhere.urls.check)).html,
                new RegExp(b.invoice, 'u'),
              );
              const crossed = await elsewhere.send(elsewhere.urls.check, {
                tickButton: 'Issue',
                [`tick_${b.invoice}`]: '1',
              });
              assert.notEqual(crossed.status, 200);
              assert.equal(await issued(b.invoice), false);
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
