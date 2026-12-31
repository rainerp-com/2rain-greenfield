// postgres-suite: postgres-847 (estimate 20 s)
/**
 * CASH-BASIS-1: every way an entry is posted has one answer to the question when
 * its income and costs count. The ways are read out of the database itself: the
 * reasons its functions write on an entry, the kinds an entry can have, and why a
 * paper can be without one; the kinds of account, and the ways to split a cost
 * that is added to goods. A new one fails here until somebody has answered it, in
 * `ledger_cash_parts` and in this file.
 *
 * Of BOOKS-GAPS-1: a journal taken back has no reason of its own, it is the kind
 * `reversal` and counts by its lines as the first one did; money between own
 * accounts is a journal by hand; a write-off is a paper, asked for below.
 *
 * NOT SEEN HERE: a reason that is built from parts, or handed over from
 * TypeScript, and a known reason that gets a line on another account. Whoever
 * adds one draws it in `when-paid-drawn.ts`: when all is settled in the end, both
 * profits have to be the same.
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

import { WRITTEN_OFF_ROLE } from '../../packages/canonical-model/src/record-members.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

/** A paper counts by what is settled of it; money on its day; spread lines when
 * paid, and their months are left out; goods as the report says; every other
 * entry by its lines: with money on its day, else without money. */
const ANSWERS: Readonly<Record<string, string>> = {
  'openItem.issue': 'paper',
  'openItem.void': 'paper',
  'openItem.carryIn': 'before',
  'openItem.carryInVoid': 'before',
  // BOOKS-IN-1: balances and months of old books hold money and everything else
  // in one entry. What the money was for is not in it: one line that is not
  // sorted, never income or a cost of that day.
  'opening.balances': 'not sorted',
  'opening.balancesBack': 'not sorted',
  'opening.history': 'not sorted',
  'opening.historyOut': 'not sorted',
  'opening.historyBack': 'not sorted',
  'opening.historyBackOut': 'not sorted',
  'recognition.run': 'left out',
  'recognition.end': 'left out',
  'recognition.reverse': 'left out',
  'stock.receipt': 'goods',
  'stock.receiptMirror': 'goods',
  'stock.release': 'goods',
  'stock.shipment': 'goods',
  'stock.shipmentMirror': 'goods',
  'stock.shipmentPartReturn': 'goods',
  'stock.supplierReturn': 'goods',
  'stock.supplierTakeBack': 'goods',
  'stock.difference': 'goods',
  'stock.differenceMirror': 'goods',
  'stock.opening': 'goods',
  'stock.openingMirror': 'goods',
  'stock.companyMove': 'goods',
  'stock.companyMoveMirror': 'goods',
  'stock.costAdded': 'goods',
  'stock.costUndone': 'goods',
  'stock.finished': 'goods',
  'stock.finishUndone': 'goods',
  'stock.costWaits': 'goods',
  'stock.costWaitsBack': 'goods',
  'stock.ownUse': 'goods',
  'stock.ownUseMirror': 'goods',
  'stock.fromOwnUse': 'goods',
  'bank.difference': 'by its lines',
  'bank.differenceUndo': 'by its lines',
  'bank.fee': 'by its lines',
  'bank.interest': 'by its lines',
  'bank.postReversal': 'by its lines',
  'bank.deposit': 'by its lines',
  'bank.depositVoid': 'by its lines',
  'fixedAsset.depreciation': 'by its lines',
  'fixedAsset.depreciationReversal': 'by its lines',
  'fixedAsset.disposal': 'by its lines',
  'postingRule.post': 'by its lines',
  'postingRule.reverse': 'by its lines',
  'intercompany.post': 'by its lines',
  'intercompany.reversal': 'by its lines',
  // CURRENCY-1: money between two own accounts, the money of the books beside a
  // payment, and entries of home money only, whose own amounts are nothing.
  'currency.exchange': 'by its lines',
  'currency.exchangeVoid': 'by its lines',
  'currency.monthEnd': 'by its lines',
  'currency.monthEndBack': 'by its lines',
  'settlement.exchange': 'by its lines',
  'settlement.exchangeBack': 'by its lines',
  // TAX-BOXES-1: only accounts of tax and what is owed: no income, no cost.
  'tax.returnFiled': 'by its lines',
};
const KINDS = [
  'manual',
  'opening',
  'posting',
  'reclass',
  'recognition',
  'repost',
  'reversal',
];

/** What a line on each kind of account is. `waits`: it counts once its money
 * moves; `waits when paid for`: only where goods count when they are paid for. */
const ACCOUNTS: Readonly<Record<string, string>> = {
  cash: 'money',
  undeposited_funds: 'money',
  receivable: 'owed on a paper',
  payable: 'owed on a paper',
  accrued_liability: 'waits',
  deferred_revenue: 'waits',
  prepaid_expense: 'waits',
  inventory_asset: 'waits when paid for',
  cost_of_sales: 'goods',
  purchase_price_variance: 'goods',
  stock_differences: 'goods',
  revenue: 'income',
  other_income: 'income',
  discounts_given: 'income',
  expense: 'cost',
  other_expense: 'cost',
  bank_fees: 'cost',
  rounding_difference: 'cost',
  tax_payable: 'tax',
  tax_recoverable: 'tax',
  customer_deposits: 'held for later',
  supplier_prepayments: 'held for later',
  opening_balance: 'from before these books',
  // No income and no cost: what is written against these counts on its own day.
  accumulated_depreciation: 'apart',
  currency_clearing: 'apart',
  customer_credit: 'apart',
  exchange_gain: 'income',
  exchange_loss: 'cost',
  fixed_asset: 'apart',
  loan: 'apart',
  other_current_asset: 'apart',
  other_current_liability: 'apart',
  owner_equity: 'apart',
  retained_earnings: 'apart',
  supplier_credit: 'apart',
};
/** Where goods count when they are sold or used: is a cost that was added to
 * goods taken off the line of the bill it came from? */
const SPLITS: Readonly<Record<string, string>> = {
  value: 'off the bill',
  quantity: 'off the bill',
  typed: 'off the bill',
  gathered: 'by its own entry, stock.finished',
  bill: 'by the bill itself: its own lines say it',
};

/** Words in the same functions that stand on no entry: what a claim is called,
 * and what a refusal says. */
const NO_REASON = [
  'bank.entryUnknown',
  'credit.issue',
  'credit.void',
  'ledger.costObjectUnavailable',
  'ledger.dimensionUnavailable',
  'openItemCarryIn.adoptMismatch',
  'openItemCarryIn.amountMismatch',
  'stock.return',
  'stock.takeBack',
  'stockAccounting.receiptInUse',
];

test('every way an entry is posted has an answer', async () => {
  await withEphemeralPostgres('when-paid-ways', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(
        client,
        await loadMigrations(resolve('db/migrations')),
      );
      // Every function that writes an entry, itself or through another one, and
      // each word of the form `engine.act` in it.
      const { rows } = await client.query<{ word: string }>(
        `WITH RECURSIVE f AS (SELECT p.proname AS name,
              regexp_replace(regexp_replace(p.prosrc,'--[^\\n]*','','g'),'RAISE EXCEPTION ''[^'']*''','','g') AS src
            FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('platform','north_star_internal')),
          writers AS (SELECT f.name,f.src FROM f WHERE f.name='ledger_write_entry'
            UNION SELECT f.name,f.src FROM f JOIN writers w ON f.src ~ ('\\m'||w.name||'\\s*[(]'))
        SELECT DISTINCT m[1] AS word FROM writers w,regexp_matches(w.src,'''([a-z][A-Za-z]*[.][a-z][A-Za-z]*)''','g') m ORDER BY 1`,
      );
      const words = rows.map(({ word }) => word);
      const known = new Set([...Object.keys(ANSWERS), ...NO_REASON]);
      assert.deepEqual(
        words.filter((word) => !known.has(word)),
        [],
        'a new way to post an entry has no answer yet: when do its income and costs count?',
      );
      assert.deepEqual(
        // An opposite is written with one word more.
        [...known].filter(
          (word) =>
            !words.includes(word) &&
            !words.includes(word.replace(/Mirror$/u, '')),
        ),
        [],
        'an answer to a way that is not there any more',
      );
      const listed = async (table: string, constraint: string) => {
        const { rows: found } = await client.query<{ said: string }>(
          'SELECT pg_get_constraintdef(oid) AS said FROM pg_constraint WHERE conrelid=$1::regclass AND conname=$2',
          [table, constraint],
        );
        return [...found[0]!.said.matchAll(/'([A-Za-z]+)'::text/gu)]
          .map(([, one]) => one!)
          .sort();
      };
      assert.deepEqual(
        await listed(
          'platform.ledger_entries',
          'ledger_entries_entry_kind_check',
        ),
        KINDS,
        'a new kind of entry has no answer yet',
      );
      const { rows: kinds } = await client.query<{ kind: string }>(
        `SELECT split_part(role_id,':role.',2) AS kind FROM platform.ledger_core_roles ORDER BY 1`,
      );
      assert.deepEqual(
        kinds.map(({ kind }) => kind),
        Object.keys(ACCOUNTS).sort(),
        'a new kind of account has no answer yet: does a line on it count, and when?',
      );
      const { rows: splits } = await client.query<{ said: string }>(
        `SELECT pg_get_constraintdef(oid) AS said FROM pg_constraint
          WHERE conrelid='platform.stock_cost_additions'::regclass AND conname='stock_cost_additions_split_check'`,
      );
      assert.deepEqual(
        [
          ...new Set(
            [...splits[0]!.said.matchAll(/'([A-Za-z]+)'::text/gu)].map(
              ([, one]) => one!,
            ),
          ),
        ].sort(),
        Object.keys(SPLITS).sort(),
        'a new way to split an added cost has no answer yet: is it taken off its bill?',
      );
      // The function takes off its bill what this table says, no more and no less.
      const { rows: parts } = await client.query<{ taken: string }>(
        `SELECT substring(prosrc from 'a[.]split IN [(]([^)]*)[)]') AS taken FROM pg_proc WHERE proname='ledger_cash_parts'`,
      );
      assert.deepEqual(
        [...parts[0]!.taken.matchAll(/'([a-z]+)'/gu)].map(([, one]) => one),
        Object.keys(SPLITS).filter((one) => SPLITS[one] === 'off the bill'),
      );
      // What writes off what a customer never pays is no income and no cost: the
      // function knows it by the one mark the design has (`isWriteOff`).
      const { rows: marks } = await client.query<{ role: string }>(
        `SELECT substring(prosrc from 'allowedRoleIds}'' [?] ''([^'']+)''') AS role FROM pg_proc WHERE proname='ledger_cash_settled'`,
      );
      assert.equal(marks[0]!.role, WRITTEN_OFF_ROLE);
      // A paper without an entry counts nowhere: neither it nor its settlements.
      assert.deepEqual(
        await listed(
          'platform.open_item_post_dispositions',
          'open_item_post_dispositions_not_posted_check',
        ),
        ['booksNotStarted', 'undeclared', 'zeroTotal'],
      );
      // Only the application's own read role asks, and only for the two.
      const { rows: may } = await client.query<{ name: string; who: string }>(
        `SELECT p.proname AS name,string_agg(coalesce(r.rolname,'PUBLIC'),',') AS who
           FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) g LEFT JOIN pg_roles r ON r.oid=g.grantee
          WHERE p.proname LIKE 'ledger\\_cash\\_%' AND g.grantee<>p.proowner GROUP BY 1 ORDER BY 1`,
      );
      assert.deepEqual(may, [
        { name: 'ledger_cash_lines', who: 'north_star_module_runtime' },
        { name: 'ledger_cash_steps', who: 'north_star_module_runtime' },
      ]);
    } finally {
      client.release();
    }
  });
});
