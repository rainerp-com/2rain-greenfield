import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  FixedAssetRefusal,
  depreciationSchedule,
  disposalLines,
  periodEndOf,
  periodIndexOf,
  roundHalfEvenRatio,
  straightLinePeriod,
} from '../../packages/canonical-model/src/fixed-asset-depreciation.js';

const refusal = (code: string) => (error: unknown) =>
  error instanceof FixedAssetRefusal && error.code === code;
const asset = (cost: bigint, residual: bigint, lifeMonths: number) => ({
  cost,
  residual,
  lifeMonths,
  method: 'straightLine' as const,
  inService: '2026-03-15',
});
const sum = (values: bigint[]) => values.reduce((a, b) => a + b, 0n);

test('half-even rounding rounds an exact half to the even neighbour', () => {
  assert.equal(roundHalfEvenRatio(5n, 2n), 2n);
  assert.equal(roundHalfEvenRatio(7n, 2n), 4n);
  assert.equal(roundHalfEvenRatio(10n, 4n), 2n);
  assert.equal(roundHalfEvenRatio(11n, 4n), 3n);
  assert.equal(roundHalfEvenRatio(9n, 4n), 2n);
});

test('straight line: equal periods and the final period absorbs the remainder', () => {
  // 1,000.00 cost, 100.00 residual, 36 months: 900.00 / 36 = 25.00 exactly.
  const even = depreciationSchedule(asset(100_000n, 10_000n, 36));
  assert.ok(even.every((amount) => amount === 2_500n));
  // 1,000.00 over 3 months: 333.33, 333.33, 333.34.
  assert.deepEqual(depreciationSchedule(asset(100_000n, 0n, 3)), [
    33_333n,
    33_333n,
    33_334n,
  ]);
  // 200.00 over 3 months: 66.67, 66.67, 66.66 (the remainder may be smaller).
  assert.deepEqual(depreciationSchedule(asset(20_000n, 0n, 3)), [
    6_667n,
    6_667n,
    6_666n,
  ]);
});

test('every schedule totals exactly cost minus residual and never goes negative', () => {
  for (const cost of [1n, 2n, 3n, 7n, 99n, 1_001n, 123_457n, 9_999_999n])
    for (const residual of [0n, 1n, cost / 3n])
      for (const life of [1, 2, 3, 4, 6, 7, 12, 36, 60, 121]) {
        if (residual >= cost) continue;
        const schedule = depreciationSchedule(asset(cost, residual, life));
        assert.equal(schedule.length, life);
        assert.equal(
          sum(schedule),
          cost - residual,
          `${cost}/${residual}/${life}`,
        );
        let accumulated = 0n;
        for (const amount of schedule) {
          assert.ok(
            amount >= 0n,
            `negative period ${cost}/${residual}/${life}`,
          );
          accumulated += amount;
          assert.ok(accumulated <= cost - residual, 'below residual');
        }
      }
});

test('a small amount over many periods stops at residual before the final period', () => {
  // 4 minor units over 6 months: per = round(0.667) = 1; periods 1-4 take 1
  // each and the remaining periods post nothing.
  assert.deepEqual(straightLinePeriod(4n, 6, 5), 0n);
  assert.deepEqual(depreciationSchedule(asset(4n, 0n, 6)), [
    1n,
    1n,
    1n,
    1n,
    0n,
    0n,
  ]);
});

test('periods are calendar months from the in-service month', () => {
  assert.equal(periodIndexOf('2026-03-15', '2026-03'), 1);
  assert.equal(periodIndexOf('2026-03-15', '2027-02'), 12);
  assert.equal(periodIndexOf('2026-03-15', '2026-02'), 0);
  assert.equal(periodEndOf('2026-02'), '2026-02-28');
  assert.equal(periodEndOf('2028-02-10'), '2028-02-29');
  assert.equal(periodEndOf('2026-12'), '2026-12-31');
});

test('invalid assets are refused by name', () => {
  assert.throws(
    () => depreciationSchedule(asset(100n, 100n, 3)),
    refusal('fixedAsset.invalidAmounts'),
  );
  assert.throws(
    () => depreciationSchedule(asset(100n, -1n, 3)),
    refusal('fixedAsset.invalidAmounts'),
  );
  assert.throws(
    () => depreciationSchedule(asset(100n, 0n, 0)),
    refusal('fixedAsset.invalidLife'),
  );
  assert.throws(
    () =>
      depreciationSchedule({
        ...asset(100n, 0n, 3),
        method: 'decliningBalance' as never,
      }),
    refusal('fixedAsset.methodUnsupported'),
  );
  assert.throws(
    () => straightLinePeriod(100n, 3, 4),
    refusal('fixedAsset.periodOutOfLife'),
  );
});

test('disposal removes cost and accumulated depreciation and books the difference', () => {
  // Cost 1,000, accumulated 600, sold for 500: gain 100.
  assert.deepEqual(disposalLines(100_000n, 60_000n, 50_000n), [
    { account: 'asset', side: 'C', amount: 100_000n },
    { account: 'accumulated', side: 'D', amount: 60_000n },
    { account: 'proceeds', side: 'D', amount: 50_000n },
    { account: 'disposal', side: 'C', amount: 10_000n },
  ]);
  // Scrapped with nothing received: loss equals net book value.
  assert.deepEqual(disposalLines(100_000n, 60_000n, 0n), [
    { account: 'asset', side: 'C', amount: 100_000n },
    { account: 'accumulated', side: 'D', amount: 60_000n },
    { account: 'disposal', side: 'D', amount: 40_000n },
  ]);
  for (const [cost, acc, proceeds] of [
    [100n, 0n, 0n],
    [100n, 100n, 0n],
    [100n, 37n, 63n],
    [100n, 37n, 500n],
  ] as const) {
    const lines = disposalLines(cost, acc, proceeds);
    const debit = sum(lines.filter((l) => l.side === 'D').map((l) => l.amount));
    const credit = sum(
      lines.filter((l) => l.side === 'C').map((l) => l.amount),
    );
    assert.equal(debit, credit);
  }
  assert.throws(
    () => disposalLines(100n, 101n, 0n),
    refusal('fixedAsset.invalidAmounts'),
  );
});

// FIXED-ASSETS-1 review S2: the journal has no general "this entry was
// mirrored" link, so the fixed-asset register enumerates the mirror producers
// (north_star_internal.fixed_asset_entry_stands). A migration that introduces a
// new void or mirror reason code must extend that function and this list.
test('every journal mirror reason code is one the fixed-asset register knows', () => {
  const known = [
    // BANK-RECONCILIATION-1 (batch 245): a deposit void mirrors a deposit,
    // whose lines are a debit on a cash-role account and credits on
    // undeposited funds (0199 bank_apply_deposit), never a debit on a
    // fixed-asset-role account, so neither can be a cost line the register
    // takes (0191 fixed_asset_account requires role.fixed_asset); asserted
    // below, as stock mirrors are by touching only stock-owned accounts.
    'bank.depositVoid',
    // BANK-RECONCILIATION-1: a statement-line post's reversal mirrors a post
    // whose counter account is bank fees, other expense or other income
    // (0199 bank_apply_line_post), never a fixed-asset-role account.
    'bank.postReversal',
    // BILL-PRICE-1: the words that refuse a take dated before a void, never the
    // reason of an entry: the void's own is `openItem.void` below (0348).
    'billPrice.beforeVoid',
    // SUPPLIER-CREDIT-1: the reason of a credit's claim, never of an entry: the
    // void's own entry is `openItem.void` below (0251 supplier_credit_void).
    'credit.void',
    // CURRENCY-1 (0417): money that changed its currency, taken back. Its lines
    // are on two accounts that hold money and on the account in between
    // (currency_clearing), never a fixed-asset-role account.
    'currency.exchangeVoid',
    // FIXED-ASSETS-1: the register's own rules, refused by rule id in
    // fixed_asset_entry_stands.
    'fixedAsset.depreciationReversal',
    'openItem.carryInVoid',
    'openItem.void',
    // ADOPT-1 (0506): the words that refuse a void paper in a list of older
    // ones, before anything is booked; never the reason of an entry. Nobody
    // with a fixed asset meets it there: the asset and its entries stay as they are.
    'openItemAdopt.paperVoid',
    // INTERCOMPANY-REVERSAL-ASSET-1 (joined by BATCH-249C): an intercompany
    // step's reversal, known to both register functions through
    // intercompany_entry_undone / intercompany_reversed_entry (0212).
    'intercompany.reversal',
    // POSTING-RULES-2 (batch-246 review H2): a posting rule's reverse, known
    // to fixed_asset_entry_stands and fixed_asset_source_guard through
    // posting_rule_entry_undone / posting_rule_reversed_entry (0211).
    'postingRule.reverse',
    // DEFERRED-REVENUE-1: mirrors a recognition entry (deferred revenue to
    // revenue roles only), never a fixed-asset-role debit.
    'recognition.reverse',
    // INTERCO-STOCK-1 (0384): mirrors a half of a move between two own
    // companies, whose lines are on Inventory and on the pair's own accounts,
    // other current asset and liability only (0185 designates no other kind).
    'stock.companyMoveMirror',
    // COUNT-BOOKS-1 (0299): mirrors a count, scrap or damage, whose lines are
    // on Inventory and Stock differences only (asserted below).
    'stock.differenceMirror',
    // MADE-COST-1 (0406): mirrors a piece that became own equipment. That entry
    // IS the cost of an asset, so the act withdraws the asset first, in the same
    // transaction, and the guard refuses it while the asset stands.
    'stock.ownUseMirror',
    'stock.receiptMirror',
    'stock.shipmentMirror',
    // STOCK-ACCOUNTING: stock-owned accounts only, as the stock mirrors.
    'stockAccounting.heldReversal',
    'stockAccounting.partialReversal',
  ];
  // Nothing found by the widened census is left unknown to the register
  // (POSTING-RULES-2 found `intercompany.reversal`; INTERCOMPANY-REVERSAL-
  // ASSET-1 taught it).
  const unguarded: string[] = [];
  const found = new Set<string>();
  for (const file of readdirSync('db/migrations').filter((name) =>
    name.endsWith('.sql'),
  ))
    for (const match of readFileSync(
      join('db/migrations', file),
      'utf8',
    ).matchAll(
      /'([a-z][A-Za-z]*\.(?:[a-z][A-Za-z]*(?:Void|Mirror|Reverse|Reversal)|void|mirror|reverse|reversal))'/gu,
    ))
      found.add(match[1]!);
  // MARK-SENT-1 (0243): a refusal's name that ends like a mirror's reason. It
  // is only ever raised, so no journal carries it.
  const raised = 'openItem.sendVoid';
  const sends = readFileSync('db/migrations/0243_open_item_sends.sql', 'utf8');
  assert.equal(
    sends.split(`'${raised}'`).length,
    sends.split(`RAISE EXCEPTION '${raised}'`).length,
  );
  assert.ok(found.delete(raised));
  assert.deepEqual([...found].sort(), [...known, ...unguarded].sort());
  const stands = readFileSync(
    'db/migrations/0191_fixed_asset_register.sql',
    'utf8',
  );
  for (const code of known.filter((c) => c.startsWith('openItem.')))
    assert.ok(stands.includes(`'${code}'`), code);
  assert.ok(stands.includes("LIKE 'stock.%'"));
  // The rule mirror and the intercompany reversal: the latest definitions of
  // both register functions.
  const ruled = readFileSync(
    'db/migrations/0212_intercompany_reversal_asset.sql',
    'utf8',
  );
  assert.ok(
    ruled.includes('OR north_star_internal.posting_rule_entry_undone(x)') &&
      ruled.includes(
        'CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_entry_stands',
      ),
    'fixed_asset_entry_stands does not know the rule mirror',
  );
  // ASSET-VOID-GUARD-1 stated the guard again.
  const guard = readFileSync('db/migrations/0344_asset_void_guard.sql', 'utf8');
  assert.ok(
    guard.includes('OR x.entry_id = ruled\n') &&
      guard.includes("'postingRule.reverse', 'intercompany.reversal') THEN"),
    'fixed_asset_source_guard does not know the rule mirror',
  );
  assert.ok(
    ruled.includes('OR north_star_internal.intercompany_entry_undone(x)') &&
      guard.includes('OR x.entry_id = stepped)'),
    'the register functions do not know the intercompany reversal',
  );
  // MADE-COST-1 states `fixed_asset_entry_stands` again, with every clause, and
  // admits one stock entry: that of a piece that became own equipment.
  const own = readFileSync('db/migrations/0406_made_cost.sql', 'utf8');
  const again = own.slice(
    own.indexOf(
      'FUNCTION north_star_internal.fixed_asset_entry_stands(company uuid',
    ),
  );
  const body = again.slice(0, again.indexOf('END $$;'));
  for (const clause of [
    "x.entry_kind = 'reversal' OR x.reverses_entry_id IS NOT NULL",
    "IN ('openItem.void','openItem.carryInVoid')",
    "(coalesce(x.reason_code, '') LIKE 'stock.%'",
    "AND NOT (x.reason_code='stock.ownUse' AND EXISTS (SELECT FROM platform.own_equipment_moves w",
    'OR north_star_internal.posting_rule_entry_undone(x)',
    'OR north_star_internal.intercompany_entry_undone(x)',
  ])
    assert.ok(body.includes(clause), clause);
  assert.ok(
    !own.includes('FUNCTION north_star_internal.fixed_asset_source_guard'),
  );
  // No later migration re-creates either function without these clauses.
  for (const file of readdirSync('db/migrations').filter(
    (name) =>
      name.endsWith('.sql') &&
      name > '0212_intercompany_reversal_asset.sql' &&
      name !== '0344_asset_void_guard.sql' &&
      name !== '0406_made_cost.sql',
  )) {
    const later = readFileSync(join('db/migrations', file), 'utf8');
    assert.ok(
      !/FUNCTION north_star_internal\.fixed_asset_(entry_stands|source_guard)\b/u.test(
        later,
      ),
      `${file} re-creates a register function after 0212 and 0344`,
    );
  }
  assert.ok(!guard.includes('fixed_asset_entry_stands(company uuid, entry'));
  assert.ok(
    stands.includes("ARRAY['northstar.ledger:role.fixed_asset']"),
    'a cost line must be on a fixed-asset-role account',
  );
  const bank = readFileSync(
    'db/migrations/0199_bank_reconciliation.sql',
    'utf8',
  );
  assert.ok(bank.includes("a.kind_role_id = 'northstar.ledger:role.cash'"));
  assert.ok(
    bank.includes("a.kind_role_id = 'northstar.ledger:role.undeposited_funds'"),
  );
});
