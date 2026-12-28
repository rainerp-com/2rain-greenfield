// postgres-suite: postgres-242 (estimate 20 s)
/**
 * CASH-BASIS-1: every way an entry is posted has one answer to the question when
 * its income and costs count. The ways are read out of the database itself: the
 * reasons its functions write on an entry, the kinds an entry can have, and why a
 * paper can be without one. A new way fails here until somebody has answered it,
 * in `ledger_cash_parts` and in this table.
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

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
