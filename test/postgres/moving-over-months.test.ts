// postgres-suite: postgres-917 (estimate 240 s)
/**
 * BOOKS-IN-1, part 2: the old books of the year in which these start, month by
 * month. Twelve months whose trial balance at each month end is the one of the
 * list, and not a cent of it on any day since the start. The figures are made up
 * here and worked out here, and the books are asked for them by plain sums.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { setClosedThroughAsOwner } from '../helpers/ledger-closed-through-fixture.js';
import { BILL, INVOICE } from '../helpers/move-in-world.js';
import {
  chooses,
  JOURNAL,
  OLD_BOOKS,
  withMovingOver,
} from '../helpers/moving-over-world.js';

/** The books start on the first of this month; the old year is the twelve before. */
const today = new Date();
const monthAt = (by: number) =>
  new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + by, 1))
    .toISOString()
    .slice(0, 10);
const START = monthAt(0);
const endOf = (first: string) => {
  const day = new Date(`${first}T00:00:00Z`);
  return new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 0))
    .toISOString()
    .slice(0, 10);
};
const MONTHS = Array.from({ length: 12 }, (_, at) => monthAt(at - 12));

// In cents. Where each account stood before the old year.
type Books = Record<string, number>;
const BEFORE: Books = {
  '1010': 400000,
  '1100': 100000,
  '1400': 5000,
  '1500': 800000,
  '2000': -60000,
  '2300': -20000,
  '3000': -985000,
  '3500': -240000,
};
/** What each month moved: sales on account, money that came, rent, a bill; and in
 * the fourth the goods that were there were used up. */
const moved = (month: number): Books => ({
  '1010': 90000 + month * 1000 - 30000,
  '1100': 10000,
  ...(month === 3 && { '1400': -5000 }),
  '2000': -5000,
  '4000': -(100000 + month * 1000),
  '6000': month === 3 ? 40000 : 35000,
});
const plus = (a: Books, b: Books): Books =>
  Object.fromEntries(
    [...new Set([...Object.keys(a), ...Object.keys(b)])]
      .sort()
      .map((code) => [code, (a[code] ?? 0) + (b[code] ?? 0)])
      .filter(([, value]) => value !== 0),
  );
const STOOD = MONTHS.reduce<Books[]>(
  (all, _, at) => [...all, plus(all.at(-1) ?? BEFORE, moved(at))],
  [],
);
const written = (cents: number) =>
  (Math.abs(cents) / 100).toFixed(2).replace(/\B(?=(?:\d{3})+\.)/gu, ',');
const rowsOf = (month: string, books: Books) =>
  Object.entries(books).map(([code, cents]) => [
    month.slice(0, 7),
    code,
    cents > 0 ? written(cents) : '',
    cents < 0 ? written(cents) : '',
  ]);
const HEAD = ['Month', 'Account', 'Debit', 'Credit'];
const STOOD_LIST = [
  HEAD,
  ...MONTHS.flatMap((month, at) => rowsOf(month, STOOD[at]!)),
];
const MOVED_LIST = [
  HEAD,
  ...rowsOf(monthAt(-13), BEFORE),
  ...MONTHS.flatMap((month, at) => rowsOf(month, moved(at))),
];

test('twelve months of old books', { timeout: 900_000 }, async (t) =>
  withMovingOver('moving-over-months', async (w) => {
    await w.party('C-01', 'Aspen');
    await w.party('S-01', 'Cedar Supply');
    await w.books(COMPANY, START);
    // The year of the calendar, as an owner sets it, is the twelve months.
    await setClosedThroughAsOwner(
      w.pool,
      'UPDATE platform.business_calendar_versions SET fiscal_year_start_month=$1',
      [Number(MONTHS[0]!.slice(5, 7))],
    );
    for (const [code, kind, label] of [
      ['1010', 'cash', 'Bank'],
      ['1400', 'inventory_asset', 'Goods'],
      ['2050', 'accrued_liability', 'Goods without a bill'],
      ['1500', 'fixed_asset', 'Machines'],
      ['2100', 'other_current_liability', 'Prepaid by guests'],
      ['2300', 'customer_deposits', 'Deposits'],
      ['3000', 'owner_equity', 'Owner'],
      ['3500', 'retained_earnings', 'Earlier years'],
      ['6000', 'expense', 'Rent'],
    ] as const)
      await w.put(code, kind, label);
    // This company keeps stock in the books already: only stock documents write
    // that account, and old books by month alone.
    await setClosedThroughAsOwner(
      w.pool,
      `WITH both_ AS (SELECT a.tenant_id,a.environment_id,a.company_id,a.account_id AS goods,b.account_id AS waits FROM platform.ledger_accounts a
              JOIN platform.ledger_accounts b USING (tenant_id,environment_id,company_id) WHERE a.company_id=$1 AND a.account_code='1400' AND b.account_code='2050'),
            held AS (INSERT INTO platform.ledger_origin_accounts SELECT tenant_id,environment_id,company_id,unnest(ARRAY[goods,waits]) FROM both_)
          INSERT INTO platform.stock_accounting_companies SELECT s.tenant_id,s.environment_id,s.company_id,s.goods,s.waits,p.release_id
            FROM both_ s JOIN platform.active_release_pointers p USING (tenant_id,environment_id)`,
      [COMPANY],
    );
    /** Where all accounts stand at the end of a day, by plain sums. */
    const at = async (day: string, from = '0001-01-01') =>
      Object.fromEntries(
        (
          await w.asOwner<{ code: string; net: number }>(
            `SELECT a.account_code AS code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::float8 AS net
                 FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                 JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
                WHERE l.company_id=$1 AND x.accounting_date BETWEEN $3 AND $2 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0 ORDER BY 1`,
            [COMPANY, day, from],
          )
        ).map(({ code, net }) => [code, net]),
      );
    const C = endOf(MONTHS[11]!);
    /** The same sums as the ledger keeps them for its reports. */
    const kept = async () =>
      w.asOwner(
        `SELECT to_char(b.accounting_month,'YYYY-MM') AS month,a.account_code AS code,(sum(b.debit_total)-sum(b.credit_total))::float8 AS net
             FROM platform.ledger_balances b JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
            WHERE b.company_id=$1 GROUP BY 1,2 HAVING sum(b.debit_total)<>sum(b.credit_total) ORDER BY 1,2`,
        [COMPANY],
      );

    let balances = '';
    await t.test('first the balances', async () => {
      assert.match(
        (await w.start(OLD_BOOKS)).text,
        /are not in yet\. Bring them in first/u,
      );
      const papers = async (local: string, rows: string[][]) => {
        const read = await w.read(local, rows);
        assert.match((await w.confirm(local, read)).text, /Added/u);
      };
      const last = STOOD.at(-1)!;
      await papers(INVOICE, [
        ['Customer', 'Number', 'Date', 'Due date', 'Amount left'],
        ['Aspen', 'INV-7', MONTHS[10]!, '', String(last['1100']! / 100)],
      ]);
      await papers(BILL, [
        ['Supplier', 'Number', 'Date', 'Due date', 'Amount left'],
        ['Cedar Supply', 'B-7', MONTHS[10]!, '', String(-last['2000']! / 100)],
      ]);
      const asked = await w.brought(JOURNAL, [
        HEAD.slice(1),
        ...rowsOf(MONTHS[11]!, last).map((row) => row.slice(1)),
      ]);
      const page = await w.says(
        JOURNAL,
        asked,
        chooses(asked.html, { '2300': '2100' }),
      );
      balances = page.jobId;
      assert.match((await w.begun(JOURNAL, page)).text, /Saved: 1\./u);
    });
    const since = await at(START);
    const before = await kept();
    const { 2300: deposits, ...others } = STOOD.at(-1)!;
    assert.deepEqual(since, { ...others, '2100': deposits });

    const bring = async (rows: string[][], way: string) => {
      const asked = await w.brought(OLD_BOOKS, rows, { way });
      // An old account that only payments write here goes to another one.
      return /data-import-words/u.test(asked.html)
        ? w.says(OLD_BOOKS, asked, {
            ...chooses(asked.html, { '2300': '2100' }),
            way,
          })
        : asked;
    };
    /** Every month as the list has it, and no day since. */
    const agrees = async () => {
      for (const [month, first] of MONTHS.entries()) {
        const { 2300: held = 0, ...rest } = STOOD[month]!;
        if (month < 11)
          assert.deepEqual(
            await at(endOf(first)),
            { ...rest, '2100': held },
            first,
          );
      }
      assert.deepEqual(await at(C), since);
      assert.deepEqual(await at('2999-12-31'), since);
    };

    await t.test('nobody guesses what the list is', async () => {
      const page = await w.brought(OLD_BOOKS, STOOD_LIST);
      assert.match(page.html, /data-import-ways/u);
      assert.match(page.text, /Say first: what the list has for each month/u);
      const wrong = await bring(STOOD_LIST, 'moved');
      assert.match(wrong.text, /Nothing to save/u, wrong.text);
      assert.match(wrong.text, /says something else than the balances/u);
    });
    let list = '';
    await t.test(
      'where accounts stood: every month, and no day since',
      async () => {
        const page = await bring(STOOD_LIST, 'stood');
        assert.match(page.text, /New 11 records/u, page.text);
        assert.match(page.text, /is not booked\. On .* it says the same/u);
        assert.deepEqual(await at(C), since, 'looking wrote something');
        list = page.jobId;
        const done = await w.begun(OLD_BOOKS, page);
        assert.match(done.text, /Saved: 11\. Not saved: 0\./u, done.text);
        await agrees();
        // The last month is what it moved: the balances less all before it.
        assert.deepEqual(
          (await at(C, MONTHS[11]))['6000'],
          35000,
          'the result of the last month',
        );
        assert.match((await w.start(OLD_BOOKS)).text, /In already in CAD: /u);
      },
    );
    await t.test(
      'once: the same list again, and the balances under it',
      async () => {
        const again = await bring(STOOD_LIST, 'stood');
        assert.match(
          again.text,
          /In already, not added again 11 records/u,
          again.text,
        );
        // Nothing is taken from under them.
        const held = await w.back(JOURNAL, balances);
        assert.match(
          held.text,
          /Old books stand on these balances: .* Take the old books by month back first/u,
          held.text,
        );
        assert.deepEqual(await at(C), since);
      },
    );
    await t.test('taken back, and what moved says the same', async () => {
      const done = await w.back(OLD_BOOKS, list);
      assert.match(
        done.review,
        /two entries are posted that are the exact opposite/u,
      );
      assert.match(done.text, /Taken back: 11\. Stay: 0\./u, done.text);
      assert.deepEqual(await at(endOf(MONTHS[10]!)), {});
      assert.deepEqual(await at(C), since);
      // What the ledger keeps for its reports is as it was, too.
      assert.deepEqual(await kept(), before);
      const page = await bring(MOVED_LIST, 'moved');
      assert.match(page.text, /New 11 records/u, page.text);
      assert.match(page.text, /are where each account stood before/u);
      list = page.jobId;
      assert.match(
        (await w.begun(OLD_BOOKS, page)).text,
        /Saved: 11\. Not saved: 0\./u,
      );
      await agrees();
    });
    await t.test(
      'a month that is refused keeps those after it out',
      async () => {
        await w.back(OLD_BOOKS, list);
        const page = await bring(STOOD_LIST, 'stood');
        assert.match(page.text, /New 11 records/u, page.text);
        const close = (day: string | null) =>
          setClosedThroughAsOwner(
            w.pool,
            'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
            [COMPANY, day],
          );
        // The first month is closed between the look and the yes.
        await close(endOf(MONTHS[0]!));
        const done = await w.begun(OLD_BOOKS, page);
        assert.match(done.text, /Saved: 0\. Not saved: 11\./u, done.text);
        assert.match(done.text, /a month before it did not come in/u);
        assert.deepEqual(await at(endOf(MONTHS[10]!)), {});
        await close(null);
        const again = await bring(STOOD_LIST, 'stood');
        assert.match(
          (await w.begun(OLD_BOOKS, again)).text,
          /Saved: 11\. Not saved: 0\./u,
        );
        await agrees();
      },
    );
    await t.test('an entry of a month never stands alone', async () => {
      const [{ month }] = (await w.asOwner<{ month: string }>(
        "SELECT entry_id AS month FROM platform.ledger_entries WHERE company_id=$1 AND reason_code='opening.history' ORDER BY entry_number LIMIT 1",
        [COMPANY],
      )) as [{ month: string }];
      // The amount at home is worked out by the table itself (CURRENCY-1).
      const [{ columns }] = (await w.asOwner<{ columns: string }>(
        `SELECT string_agg(quote_ident(attname), ',' ORDER BY attnum) AS columns FROM pg_attribute
          WHERE attrelid='platform.ledger_lines'::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`,
      )) as [{ columns: string }];

      await assert.rejects(
        w.asOwner(
          `WITH x AS (INSERT INTO platform.ledger_entries SELECT (jsonb_populate_record(x,jsonb_build_object('entry_id',gen_random_uuid(),'entry_number',900001,'operation_receipt_id',gen_random_uuid(),'record_id',gen_random_uuid()))).* FROM platform.ledger_entries x WHERE x.entry_id=$1 RETURNING *)
             INSERT INTO platform.ledger_lines (${columns}) SELECT ${columns} FROM (SELECT (jsonb_populate_record(l,jsonb_build_object('entry_id',x.entry_id))).* FROM platform.ledger_lines l,x WHERE l.entry_id=$1) made`,
          [month],
        ),
        /historyUnpaired/u,
      );
    });
    void setClosedThroughAsOwner;
  }),
);
