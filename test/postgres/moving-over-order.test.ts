// postgres-suite: postgres-882 (estimate 240 s)
/**
 * BOOKS-IN-1, part 2: old months stand on each other. A list that begins in the
 * middle of the year and the whole year after it; a list of which one month stays
 * when it is taken back; the balances changed under a list that was read; and a
 * job that was stopped and gone on with. After each the figures of every month end
 * are asked for by plain sums. The figures are made up and written out by hand.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  COMPANIES,
  JOURNAL,
  OLD_BOOKS,
  PAYMENT,
  withMovingOver,
} from '../helpers/moving-over-world.js';

/** The books start on 1 August; the year on 1 January. */
const START = '2026-08-01';
const DAY_BEFORE = '2026-07-31';
/** Where each account stood at each month end, in cents: bank, owner, sales, rent. */
const STOOD = {
  '2026-01': { 1010: 100000, 3000: -90000, 4000: -15000, 6000: 5000 },
  '2026-02': { 1010: 110000, 3000: -90000, 4000: -30000, 6000: 10000 },
  '2026-03': { 1010: 120000, 3000: -90000, 4000: -45000, 6000: 15000 },
  '2026-04': { 1010: 135000, 3000: -90000, 4000: -65000, 6000: 20000 },
  '2026-05': { 1010: 140000, 3000: -90000, 4000: -75000, 6000: 25000 },
  '2026-06': { 1010: 150000, 3000: -90000, 4000: -90000, 6000: 30000 },
  '2026-07': { 1010: 160000, 3000: -90000, 4000: -105000, 6000: 35000 },
} as const;
type Month = keyof typeof STOOD;
const MONTHS = Object.keys(STOOD) as Month[];
const OLD = MONTHS.slice(0, -1);
const END: Record<Month, string> = {
  '2026-01': '2026-01-31',
  '2026-02': '2026-02-28',
  '2026-03': '2026-03-31',
  '2026-04': '2026-04-30',
  '2026-05': '2026-05-31',
  '2026-06': '2026-06-30',
  '2026-07': DAY_BEFORE,
};
type Books = Readonly<Record<string, number>>;
const HEAD = ['Month', 'Account', 'Debit', 'Credit'];
const sides = (books: Books) =>
  Object.entries(books).map(([code, cents]) => [
    code,
    cents > 0 ? (cents / 100).toFixed(2) : '',
    cents < 0 ? (-cents / 100).toFixed(2) : '',
  ]);
const listFrom = (first: Month) => [
  HEAD,
  ...MONTHS.filter((month) => month >= first).flatMap((month) =>
    sides(STOOD[month]).map((row) => [month, ...row]),
  ),
];
const WHOLE = listFrom('2026-01');

test('old months stand on each other', { timeout: 1_200_000 }, async (t) =>
  withMovingOver('moving-over-order', async (w) => {
    await w.party('C-01', 'Aspen');
    await w.books(COMPANY, START);
    for (const [code, kind, label] of [
      ['1010', 'cash', 'Bank'],
      ['3000', 'owner_equity', 'Owner'],
      ['6000', 'expense', 'Rent'],
    ] as const)
      await w.put(code, kind, label);
    const at = async (day: string): Promise<Books> =>
      Object.fromEntries(
        (
          await w.asOwner<{ code: string; net: number }>(
            `SELECT a.account_code AS code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::float8 AS net
                 FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                 JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
                WHERE l.company_id=$1 AND x.accounting_date<=$2 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0`,
            [COMPANY, day],
          )
        ).map(({ code, net }) => [code, net]),
      );
    /** Each month end as told, and the day before the books start as ever. */
    const ends = async (
      said: (month: Month) => Books,
      last: Books = STOOD['2026-07'],
    ) => {
      for (const month of OLD)
        assert.deepEqual(await at(END[month]), said(month), month);
      assert.deepEqual(await at(DAY_BEFORE), last);
      assert.deepEqual(await at('2999-12-31'), last);
    };
    const asListed = (month: Month): Books => STOOD[month];
    const nothing = (): Books => ({});
    const bring = (rows: string[][]) =>
      w.brought(OLD_BOOKS, rows, { way: 'stood' });
    const balances = async (books: Books) => {
      const page = await w.brought(JOURNAL, [HEAD.slice(1), ...sides(books)]);
      assert.match((await w.begun(JOURNAL, page)).text, /Saved: 1\./u);
      return page.jobId;
    };
    /** Something is in the way of one month, for as long as `run` takes. */
    const inTheWay = async (
      day: string,
      reason: string,
      run: () => Promise<void>,
    ) => {
      await w.pool.query(
        `CREATE FUNCTION public.in_the_way() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'somebody is in the way'; END $$`,
      );
      await w.pool.query(
        `CREATE TRIGGER in_the_way BEFORE INSERT ON platform.ledger_entries FOR EACH ROW
             WHEN (NEW.accounting_date='${day}' AND NEW.reason_code='${reason}') EXECUTE FUNCTION public.in_the_way()`,
      );
      try {
        await run();
      } finally {
        await w.pool.query(
          'DROP TRIGGER in_the_way ON platform.ledger_entries',
        );
        await w.pool.query('DROP FUNCTION public.in_the_way()');
      }
    };
    const bulkJobs = w.app.runtime.bulkJobs!;
    const now = <T>(
      run: (view: Parameters<typeof bulkJobs.look>[0]) => Promise<T>,
    ) =>
      w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        run,
      );
    /** Begun, stopped after `turns` turns, and gone on with to its end. */
    const stoppedAndGoneOn = async (
      list: string,
      jobId: string,
      turns: number,
    ) => {
      await now((view) => bulkJobs.begin(view, COMPANY, jobId, randomUUID()));
      for (let turn = 0; turn < turns; turn++)
        await now((view) => bulkJobs.advance(view, COMPANY, jobId, 1));
      await now((view) => bulkJobs.turn(view, COMPANY, jobId, 'stop'));
      // The server does jobs too: what it took as the job was stopped comes to
      // its end.
      do await new Promise((resolve) => setTimeout(resolve, 1_500));
      while (
        (await now((view) => bulkJobs.records(view, COMPANY, jobId, ['begun'])))
          .length
      );
      const { done, rest } = await now((view) =>
        bulkJobs.look(view, COMPANY, jobId),
      );
      const asked = w.told(
        await w.jobs.settle(
          list,
          await w.jobs.pressJob(list, await w.jobs.look(list, jobId), 'rest'),
        ),
      );
      return { done, rest, asked, over: await w.begun(list, asked) };
    };

    let held = await balances(STOOD['2026-07']);
    await ends(nothing);
    let list = '';
    await t.test(
      'half a year, and the whole year read before it came in',
      async () => {
        const whole = await bring(WHOLE);
        assert.match(whole.text, /New 6 records/u, whole.text);
        assert.doesNotMatch(whole.text, /The list begins with/u);
        const half = await bring(listFrom('2026-04'));
        assert.match(half.text, /New 3 records/u, half.text);
        assert.match(
          half.text,
          /The list begins with April 2026: all that stood at its end goes into that month, also what moved since 1 January 2026/u,
        );
        assert.match(
          (await w.begun(OLD_BOOKS, half)).text,
          /Saved: 3\. Not saved: 0\./u,
        );
        list = half.jobId;
        const from = (month: Month) => (month < '2026-04' ? {} : STOOD[month]);
        await ends(from);
        // The months before would be in April a second time: the ledger says no.
        const done = await w.begun(OLD_BOOKS, whole);
        assert.match(done.text, /Saved: 0\. Not saved: 6\./u, done.text);
        assert.match(
          done.text,
          /April 2026, May 2026 and June 2026 are in already and were read without the months before\. Take them back first, then bring the whole list\./u,
        );
        await ends(from);
      },
    );
    await t.test('said before the yes, and then the whole year', async () => {
      const page = await bring(WHOLE);
      assert.match(page.text, /Nothing to save/u, page.text);
      assert.match(
        page.text,
        /April 2026, May 2026 and June 2026 are in already/u,
      );
      assert.match(
        (await w.back(OLD_BOOKS, list)).text,
        /Taken back: 3\. Stay: 0\./u,
      );
      await ends(nothing);
      const whole = await bring(WHOLE);
      assert.match(
        (await w.begun(OLD_BOOKS, whole)).text,
        /Saved: 6\. Not saved: 0\./u,
      );
      await ends(asListed);
      list = whole.jobId;
    });
    await t.test(
      'one month in the middle stays, and so do all before it',
      async () => {
        await inTheWay(END['2026-04'], 'opening.historyBack', async () => {
          const done = await w.back(OLD_BOOKS, list);
          assert.match(done.review, /The last month goes first/u);
          assert.match(done.text, /Taken back: 2\. Stay: 4\./u, done.text);
          assert.match(
            done.text,
            /April 2026 stands on the months before\. Take it back first/u,
          );
        });
        // May and June say what stood in April: nothing of them is in.
        await ends((month) =>
          month > '2026-04' ? STOOD['2026-04'] : STOOD[month],
        );
        const again = await w.back(OLD_BOOKS, list);
        assert.match(again.text, /Taken back: 4\. Stay: 0\./u, again.text);
        await ends(nothing);
      },
    );
    await t.test('later months of another list stand on it', async () => {
      const first = await bring(WHOLE);
      await inTheWay(END['2026-03'], 'opening.history', async () => {
        const done = await w.begun(OLD_BOOKS, first);
        assert.match(done.text, /Saved: 2\. Not saved: 4\./u, done.text);
      });
      const second = await bring(WHOLE);
      assert.match(second.text, /New 4 records/u, second.text);
      assert.match(
        (await w.begun(OLD_BOOKS, second)).text,
        // The first two are in already.
        /Saved: 4\. Not saved: 2\./u,
      );
      await ends(asListed);
      const held = await w.back(OLD_BOOKS, first.jobId);
      assert.match(
        held.review,
        /March 2026, April 2026, May 2026 and June 2026 stand on the months before\. Take them back first/u,
      );
      assert.match(held.text, /Taken back: 0\. Stay: 2\./u, held.text);
      await ends(asListed);
      for (const { jobId } of [second, first])
        assert.match((await w.back(OLD_BOOKS, jobId)).text, /Stay: 0\./u);
      await ends(nothing);
    });
    await t.test('the balances changed since the list was read', async () => {
      const page = await bring(WHOLE);
      assert.match(page.text, /New 6 records/u);
      assert.match((await w.back(JOURNAL, held)).text, /Taken back: 1\./u);
      const corrected = { ...STOOD['2026-07'], 1010: 161000, 4000: -106000 };
      held = await balances(corrected);
      const done = await w.begun(OLD_BOOKS, page);
      assert.match(done.text, /Saved: 0\. Not saved: 6\./u, done.text);
      assert.match(
        done.text,
        /The balances of the day before the books start changed since this list was held against them/u,
      );
      await ends(nothing, corrected);
      await w.back(JOURNAL, held);
      held = await balances(STOOD['2026-07']);
    });
    await t.test('months: stopped, and gone on with', async () => {
      const page = await bring(WHOLE);
      const { done, rest, asked, over } = await stoppedAndGoneOn(
        OLD_BOOKS,
        page.jobId,
        0,
      );
      assert.deepEqual([done, rest], [0, 6]);
      assert.match(asked.text, /New 6 records/u, asked.text);
      assert.match(over.text, /Saved: 6\. Not saved: 0\./u, over.text);
      await ends(asListed);
    });
    await t.test('accounts: stopped, and gone on with', async () => {
      const page = await w.brought(COMPANIES, [
        ['Number', 'Name', 'Kind'],
        ...Array.from({ length: 90 }, (_, n) => [
          String(7000 + n),
          `Cost ${String(n)}`,
          'Costs',
        ]),
      ]);
      assert.match(page.text, /New 90 records/u, page.text);
      const { done, rest, asked, over } = await stoppedAndGoneOn(
        COMPANIES,
        page.jobId,
        1,
      );
      assert.ok(done > 0 && rest > 0 && done + rest === 90, String(done));
      assert.match(asked.text, new RegExp(`New ${String(rest)} record`, 'u'));
      assert.match(
        over.text,
        new RegExp(`Saved: ${String(rest)}\\. Not saved: 0\\.`, 'u'),
      );
      assert.equal(
        (await w.chart()).filter(({ code }) => code.startsWith('70')).length,
        90,
      );
    });
    await t.test('open papers: stopped, and gone on with', async () => {
      const page = await w.brought(PAYMENT, [
        ['Customer', 'Number', 'Date', 'Amount left'],
        ...Array.from({ length: 90 }, (_, n) => [
          'Aspen',
          `P-${String(100 + n)}`,
          '2026-07-10',
          '2.00',
        ]),
      ]);
      assert.match(page.text, /New 90 records/u, page.text);
      const { done, rest, asked, over } = await stoppedAndGoneOn(
        PAYMENT,
        page.jobId,
        1,
      );
      assert.ok(done > 0 && rest > 0 && done + rest === 90, String(done));
      assert.match(asked.text, new RegExp(`New ${String(rest)} record`, 'u'));
      assert.match(
        over.text,
        new RegExp(`Saved: ${String(rest)}\\. Not saved: 0\\.`, 'u'),
        over.text,
      );
      // 90 credits of 2.00, each once.
      assert.equal((await w.net())['1100'], -18000);
    });
  }),
);
