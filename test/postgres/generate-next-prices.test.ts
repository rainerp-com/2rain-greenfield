// postgres-suite: postgres-812 (estimate 260 s)
/**
 * DATES-CREDIT-2 on PostgreSQL: what Generate charges says about a booking that
 * was put right is reckoned at the prices of the charge it is about to make, as
 * the form says it; what is billed is the same to the cent. By hand and in the
 * day's run and its list.
 *
 * Worked out by hand: 900.00 for 28 days, 800.00 agreed on one record since, 500.00
 * a day, so that 28 days are always the cheapest. Turns are a test case only
 * (rule 17); the code names no such type.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { OVER_BILLED_UNSEEN } from '../../packages/customization/src/rate-price-words.js';
import { chargeReasons } from '../../packages/postgres-provider/src/record-merge.js';
import { COMPANY } from '../agent/agent-world.js';
import { put } from '../helpers/hire-corrections.js';
import { hireInvoices } from '../helpers/hire-invoices.js';
import { preparing } from '../helpers/prepared-bills.js';
import { confirm, named, publish } from '../helpers/price-kind.js';
import {
  controls,
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
  type Hires,
} from '../helpers/rate-hires.js';
import { readyPages } from '../helpers/ready-to-bill.js';
import { readyToCheck } from '../helpers/ready-to-check.js';

const NS = 'northstar.app:';
const TURNS = {
  local: 'custom_turns',
  label: 'Turns',
  tools: 'Bays',
  kinds: 'Sizes',
  schedule: 'days28',
  eachPeriod: true,
  rule: 'Bay rate',
  units: ['day', 'fourWeek'],
  prices: [],
  corrections: true,
  dates: true,
} as const satisfies HireRule;
const ROLE = 'custom_turns_bays';
const FIRST = '2026-06-01T09:00';
type Hire = Awaited<ReturnType<Hires['hire']>>;

/** Without the number of a paper, which is made as it comes. */
const unnumbered = (said: string) => said.replace(/\b(H[IC])-\d+/gu, '$1');
/** What is said of the balance, and no more; null where nothing is. */
const balance = (shown: string) =>
  unnumbered(
    /CAD [\d.]+ is invoiced \(.*?(?= Price rule From | Draft this | Reason )/u.exec(
      shown,
    )?.[0] ?? '',
  ) || null;
const TOO_MUCH =
  'CAD 900.00 is invoiced (HI CAD 900.00 still stands). It costs CAD 800.00, and CAD 900.00 stands billed. That is CAD 100.00 too much: HI, 1 to 29 June 2026, 100.00 too much. For it, ';
const DRAFTED = 'A credit for CAD 100.00 is drafted, not issued yet.';
const GIVE = 'give a credit for CAD 100.00 on HI.';
const OFF =
  'CAD 900.00 already on a draft invoice is taken off it, because it is not due now.';
const COMES_OFF = `Nothing new to charge. ${OFF}`;

test(
  'DATES-CREDIT-2: Generate says what it is about to charge, and bills what it did',
  { timeout: 1_200_000 },
  async (t) => {
    await withHires(
      'generate-next-prices',
      [TURNS],
      false,
      async (w) => {
        const { app, pool, world, hire, customer } = w;
        const books = await hireInvoices({ app, pool, world });
        const ready = readyPages({ app, pool }, TURNS.local);
        const lists = readyToCheck(app.baseUrl, 'custom_hire_invoice');
        const left = async (on: Hire) =>
          lists.rowsOf(await lists.list('left'), on.recordId);
        const cents = async (on: Hire) =>
          (await ready.standing(on)).map((line) => line.cents);
        /** The newest price, published at a moment of the test's clock. */
        const publishedAt = async (at: string) => {
          const client = await pool.connect();
          try {
            await client.query('SET session_replication_role = replica');
            await client.query(
              `UPDATE platform.billing_rate_tables SET published_at=$1::timestamptz
                WHERE published_at=(SELECT max(published_at) FROM platform.billing_rate_tables)`,
              [at],
            );
            await client.query('RESET session_replication_role');
          } finally {
            client.release();
          }
        };
        const small = await named(w, 'sizes', 'Small');
        let priced = false;
        /** Out from the first of June, its first 28 days invoiced. */
        const billed = async (party: string) => {
          const on = await hire(TURNS as never, FIRST, 70, party);
          on.next.kind = small;
          on.next.booking = await on.book();
          if (!priced) {
            await publish(on, 'group', ['500', '900']);
            await publishedAt('2024-01-02');
            priced = true;
          }
          await on.out(null);
          await on.elapsed(28 * DAY + HOUR);
          await on.generate();
          const [line] = await ready.standing(on);
          assert.equal(line?.cents, '90000');
          await books.issue(line!, '2026-06-30', '900');
          return { on, party, line: line! };
        };
        type Turn = Awaited<ReturnType<typeof billed>>;
        const back = async ({ on }: Turn, ms: number) => {
          const { rows } = await pool.query<{
            bookingId: string;
            revision: number;
          }>(
            `SELECT f.booking_id::text AS "bookingId",f.revision FROM platform.booking_commitments f
               JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1`,
            [on.recordId],
          );
          await on.elapsed(ms);
          await on.step('return', { ...on.ref(rows[0]!), reason: null });
        };
        /** 800.00 for 28 days, agreed on this record alone. */
        const agreed = async ({ on }: Turn, at: string) => {
          await confirm(
            on,
            await on.post({
              ...controls(
                await on.get(true),
                'name="priceAmount0"',
                'name="priceKind" value="record"',
              ),
              priceAmount0: '500',
              priceAmount1: '800',
            }),
          );
          await publishedAt(at);
        };
        const credit = ({ party, line }: Turn, amount: string, day: string) =>
          books.credit(party, line, amount, day);
        /** The form that puts a date right: what it says, and its yes. */
        const right = async (
          { on }: Turn,
          what: 'handOver' | 'back',
          when: string,
        ) => {
          const form = await put(on, what, when, ROLE);
          assert.match(await form.press(), /Correct when [^:]*: done/u);
          return balance(form.shown);
        };
        /** What Generate says before the yes. */
        const said = async ({ on }: Turn) => {
          const { shown } = await on.prepare();
          return {
            balance: balance(shown),
            summary:
              /(?:These charges are drafted|Nothing new to charge\.|There is something to do|CAD [\d.]+ already on a draft).*?(?= CAD [\d.]+ is invoiced| Price rule From | Draft this )/u.exec(
                shown,
              )?.[0],
          };
        };

        const same = await customer('Both of one customer');
        const drafted = await billed(same);
        const other = await billed(same);
        const nothing = await billed(await customer('Nothing drafted'));
        const given = await billed(await customer('Credit given'));
        const unseen = await billed(await customer('Not for everybody'));
        const byRun = await billed(await customer('By the run'));
        const owed = await billed(await customer('Return put right'));
        const pressed = [drafted, nothing, given, byRun];
        const late = [...pressed, unseen];
        const HALF = 30.5 * DAY;
        for (const one of [...late, other]) await back(one, HALF);
        const p = await preparing({ app, pool });
        try {
          const { scheduleId } = await p.setUp(await p.owner(), TURNS.local);
          await drafted.on.elapsed(HALF + HOUR);
          for (const one of [drafted, nothing, given, unseen, other])
            await one.on.generate();
          await p.run(scheduleId);
          for (const one of [...late, other])
            assert.deepEqual(await cents(one.on), ['90000', '90000']);
          for (const one of late)
            await agreed(one, '2026-07-01T22:30:00-06:00');
          await drafted.on.elapsed(HALF + 3 * HOUR);
          const note = await credit(drafted, '100', '2026-07-02');
          const hidden = await credit(unseen, '100', '2026-07-02');
          const second = await credit(byRun, '100', '2026-07-02');
          await (await credit(given, '100', '2026-07-02')).issue();
          /** What the form says before anything is saved. */
          const forms = new Map<Turn, string | null>();
          for (const one of late)
            forms.set(one, await right(one, 'handOver', '2026-06-29T10:00'));

          await t.test(
            '100.00 of credit drafted: Generate says 100.00 too much and names the draft, as the form does',
            async () => {
              assert.match(
                forms.get(drafted)!,
                /It costs CAD 800\.00.*That is CAD 100\.00 too much: A credit for CAD 100\.00 is drafted/u,
              );
              assert.deepEqual(await said(drafted), {
                balance: TOO_MUCH + DRAFTED,
                summary: OFF,
              });
            },
          );
          await t.test(
            'whoever joins the record with another one is told that a credit is owed first',
            async () => {
              const { revision } = await world.read(
                TURNS.local,
                drafted.on.recordId,
              );
              const read = await p.view((view) =>
                app.runtime.chargesSoFar.read(view, {
                  quoteQueryId: app.runtime.chargesSoFar.quoteFor(
                    view,
                    `${NS}entity.${TURNS.local}`,
                  )!,
                  records: [{ recordId: drafted.on.recordId, revision }],
                  company: COMPANY,
                  finished: true,
                }),
              );
              assert.ok(read.status === 'read');
              assert.deepEqual(chargeReasons(read.cells[drafted.on.recordId]), [
                { kind: 'overBilled' },
              ]);
            },
          );
          await t.test('the same with nothing drafted', async () => {
            assert.match(
              forms.get(nothing)!,
              /That is CAD 100\.00 too much: give a credit for CAD 100\.00 on HI\./u,
            );
            assert.deepEqual(await said(nothing), {
              balance: TOO_MUCH + GIVE,
              summary: OFF,
            });
          });
          await t.test(
            'the same after the credit was issued: nothing is owed, and nothing is said',
            async () => {
              assert.match(forms.get(given)!, /Nothing more is owed\./u);
              // At the prices of the old draft it asked for 100.00 by hand.
              assert.deepEqual(await said(given), {
                balance: null,
                summary: COMES_OFF,
              });
            },
          );
          await t.test(
            'another record of the same customer has an invoice of its own, and nothing is said on it',
            async () => {
              assert.deepEqual(await said(other), {
                balance: null,
                summary:
                  'Nothing new to charge. Everything due so far is already on an invoice, or nothing is due yet.',
              });
              const papers = async ({ on }: Turn) =>
                (await ready.standing(on)).map(({ invoice }) => invoice);
              const [mine, theirs] = [
                await papers(drafted),
                await papers(other),
              ];
              assert.ok(!mine.some((id) => theirs.includes(id)));
            },
          );
          await t.test(
            'the day’s run bills nothing for them, and its list names each that is billed too much once, with its drafted credit',
            async () => {
              const before = await Promise.all(
                [...late, other].map((one) => cents(one.on)),
              );
              await p.run(scheduleId);
              assert.deepEqual(
                await Promise.all([...late, other].map((one) => cents(one.on))),
                before,
              );
              for (const [one, sentence, paper] of [
                [drafted, DRAFTED, note.id],
                [byRun, DRAFTED, second.id],
                [unseen, DRAFTED, hidden.id],
                [nothing, GIVE, null],
              ] as const) {
                const rows = await left(one.on);
                assert.equal(rows.length, 1);
                assert.ok(
                  unnumbered(words(rows[0]!)).includes(TOO_MUCH + sentence),
                );
                assert.equal(
                  rows[0]!.includes('Open the drafted credit'),
                  paper !== null,
                );
                if (paper) assert.ok(rows[0]!.includes(paper));
              }
              for (const one of [given, other])
                assert.deepEqual(await left(one.on), []);
              // "Ready to bill" says what is too much, and of the old draft that
              // it is not owed: two things to do.
              const rows = (await ready.pages())
                .flatMap((html) => html.match(/<tr>[\s\S]*?<\/tr>/gu) ?? [])
                .filter((row) => row.includes(drafted.on.recordId))
                .map((row) => unnumbered(words(row)));
              assert.equal(rows.length, 2);
              assert.ok(rows[0]!.includes(TOO_MUCH + DRAFTED));
              assert.match(rows[1]!, /not owed as it stands/u);
            },
          );
          await t.test(
            'pressed: the draft of 900.00 comes off, nothing is billed, and then it is said',
            async () => {
              for (const one of pressed) await one.on.generate();
              for (const one of pressed)
                assert.deepEqual(await cents(one.on), ['90000']);
              assert.deepEqual(await cents(other.on), ['90000', '90000']);
              assert.equal((await said(drafted)).balance, TOO_MUCH + DRAFTED);
              assert.equal((await said(nothing)).balance, TOO_MUCH + GIVE);
              assert.equal((await said(given)).balance, null);
            },
          );
          await t.test(
            'then it stands once in the day’s list with the drafted credit, and goes when that is issued',
            async () => {
              await p.run(scheduleId);
              for (const [one, id] of [
                [drafted, note.id],
                [byRun, second.id],
              ] as const) {
                const rows = await left(one.on);
                assert.equal(rows.length, 1);
                assert.ok(
                  unnumbered(words(rows[0]!)).includes(TOO_MUCH + DRAFTED),
                );
                assert.ok(rows[0]!.includes(id));
              }
              await note.issue();
              await second.issue();
              for (const one of [drafted, byRun])
                assert.deepEqual(await left(one.on), []);
              assert.equal((await left(nothing.on)).length, 1);
            },
          );
          await t.test(
            'a return put right, 40.00 credited: bills 800.00, and says 1,700.00, 800.00 and 40.00 by hand',
            async () => {
              await (await credit(owed, '40', '2026-07-02')).issue();
              await back(owed, 55 * DAY);
              await owed.on.elapsed(56 * DAY + HOUR);
              await owed.on.generate();
              assert.deepEqual(await cents(owed.on), ['90000', '90000']);
              await agreed(owed, '2026-07-27T09:30:00-06:00');
              await owed.on.elapsed(57 * DAY);
              const form = await right(owed, 'back', '2026-07-25T10:00');
              const { balance: shown, summary } = await said(owed);
              for (const one of [form, shown])
                assert.match(
                  one!,
                  /It costs CAD 1700\.00, and CAD 860\.00 stands billed\. The next charge bills CAD 800\.00 by itself\..* bill CAD 40\.00 by hand/u,
                );
              assert.equal(
                summary,
                'These charges are drafted onto one invoice. Total CAD 800.00. They replace CAD 900.00 already on a draft invoice.',
              );
              await owed.on.generate();
              assert.deepEqual(await cents(owed.on), ['90000', '80000']);
            },
          );
          await t.test(
            'who may not read the prices, the invoices or the credits is told no more',
            async () => {
              const without = async (permission: string) => {
                const change = (to: string) =>
                  pool.query(
                    `UPDATE platform.current_policy_permission_grants SET revoked_at=${to}
                      WHERE permission_id LIKE $1`,
                    [`${NS}permission.${permission}`],
                  );
                assert.ok(
                  (await change('transaction_timestamp()')).rowCount,
                  permission,
                );
                try {
                  return {
                    page: await unseen.on.get(),
                    list: await lists
                      .send(lists.urls.left)
                      .then(({ html }) =>
                        lists
                          .rowsOf(
                            { html, status: 200, text: '' },
                            unseen.on.recordId,
                          )
                          .join(''),
                      ),
                    generate: await unseen.on.prepare().then(
                      ({ shown }) => shown,
                      (error: Error) => error.message,
                    ),
                  };
                } finally {
                  await change('NULL');
                }
              };
              for (const [permission, tells] of [
                [`${TURNS.local}%billing_quote`, 'nothing'],
                ['custom_hire_invoice_read', 'no amount'],
                ['custom_hire_invoice_lines_read', 'no amount'],
                ['custom_hire_credit_read', 'no paper'],
              ] as const) {
                const { page, list, generate } = await without(permission);
                assert.ok(!(page + list).includes(hidden.id), permission);
                if (tells === 'no paper')
                  for (const seen of [words(page), words(list), generate])
                    assert.ok(
                      unnumbered(seen).includes(TOO_MUCH + DRAFTED),
                      permission,
                    );
                else
                  for (const seen of [words(page), words(list), generate])
                    assert.doesNotMatch(
                      seen,
                      /too much|is invoiced|CAD 100\.00|H[IC]-\d/u,
                      permission,
                    );
                assert.equal(
                  generate.includes(OVER_BILLED_UNSEEN),
                  tells === 'no amount',
                  permission,
                );
              }
            },
          );
        } finally {
          await p.close();
        }
      },
      {
        onTestClock: true,
        installed: true,
        credits: true,
        prepared: [TURNS.local],
      },
    );
  },
);
