"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const fixed_asset_depreciation_js_1 = require("../../packages/canonical-model/src/fixed-asset-depreciation.js");
const refusal = (code) => (error) => error instanceof fixed_asset_depreciation_js_1.FixedAssetRefusal && error.code === code;
const asset = (cost, residual, lifeMonths) => ({
    cost,
    residual,
    lifeMonths,
    method: 'straightLine',
    inService: '2026-03-15',
});
const sum = (values) => values.reduce((a, b) => a + b, 0n);
(0, node_test_1.default)('half-even rounding rounds an exact half to the even neighbour', () => {
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.roundHalfEvenRatio)(5n, 2n), 2n);
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.roundHalfEvenRatio)(7n, 2n), 4n);
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.roundHalfEvenRatio)(10n, 4n), 2n);
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.roundHalfEvenRatio)(11n, 4n), 3n);
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.roundHalfEvenRatio)(9n, 4n), 2n);
});
(0, node_test_1.default)('straight line: equal periods and the final period absorbs the remainder', () => {
    // 1,000.00 cost, 100.00 residual, 36 months: 900.00 / 36 = 25.00 exactly.
    const even = (0, fixed_asset_depreciation_js_1.depreciationSchedule)(asset(100000n, 10000n, 36));
    strict_1.default.ok(even.every((amount) => amount === 2500n));
    // 1,000.00 over 3 months: 333.33, 333.33, 333.34.
    strict_1.default.deepEqual((0, fixed_asset_depreciation_js_1.depreciationSchedule)(asset(100000n, 0n, 3)), [
        33333n,
        33333n,
        33334n,
    ]);
    // 200.00 over 3 months: 66.67, 66.67, 66.66 (the remainder may be smaller).
    strict_1.default.deepEqual((0, fixed_asset_depreciation_js_1.depreciationSchedule)(asset(20000n, 0n, 3)), [
        6667n,
        6667n,
        6666n,
    ]);
});
(0, node_test_1.default)('every schedule totals exactly cost minus residual and never goes negative', () => {
    for (const cost of [1n, 2n, 3n, 7n, 99n, 1001n, 123457n, 9999999n])
        for (const residual of [0n, 1n, cost / 3n])
            for (const life of [1, 2, 3, 4, 6, 7, 12, 36, 60, 121]) {
                if (residual >= cost)
                    continue;
                const schedule = (0, fixed_asset_depreciation_js_1.depreciationSchedule)(asset(cost, residual, life));
                strict_1.default.equal(schedule.length, life);
                strict_1.default.equal(sum(schedule), cost - residual, `${cost}/${residual}/${life}`);
                let accumulated = 0n;
                for (const amount of schedule) {
                    strict_1.default.ok(amount >= 0n, `negative period ${cost}/${residual}/${life}`);
                    accumulated += amount;
                    strict_1.default.ok(accumulated <= cost - residual, 'below residual');
                }
            }
});
(0, node_test_1.default)('a small amount over many periods stops at residual before the final period', () => {
    // 4 minor units over 6 months: per = round(0.667) = 1; periods 1-4 take 1
    // each and the remaining periods post nothing.
    strict_1.default.deepEqual((0, fixed_asset_depreciation_js_1.straightLinePeriod)(4n, 6, 5), 0n);
    strict_1.default.deepEqual((0, fixed_asset_depreciation_js_1.depreciationSchedule)(asset(4n, 0n, 6)), [
        1n,
        1n,
        1n,
        1n,
        0n,
        0n,
    ]);
});
(0, node_test_1.default)('periods are calendar months from the in-service month', () => {
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.periodIndexOf)('2026-03-15', '2026-03'), 1);
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.periodIndexOf)('2026-03-15', '2027-02'), 12);
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.periodIndexOf)('2026-03-15', '2026-02'), 0);
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.periodEndOf)('2026-02'), '2026-02-28');
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.periodEndOf)('2028-02-10'), '2028-02-29');
    strict_1.default.equal((0, fixed_asset_depreciation_js_1.periodEndOf)('2026-12'), '2026-12-31');
});
(0, node_test_1.default)('invalid assets are refused by name', () => {
    strict_1.default.throws(() => (0, fixed_asset_depreciation_js_1.depreciationSchedule)(asset(100n, 100n, 3)), refusal('fixedAsset.invalidAmounts'));
    strict_1.default.throws(() => (0, fixed_asset_depreciation_js_1.depreciationSchedule)(asset(100n, -1n, 3)), refusal('fixedAsset.invalidAmounts'));
    strict_1.default.throws(() => (0, fixed_asset_depreciation_js_1.depreciationSchedule)(asset(100n, 0n, 0)), refusal('fixedAsset.invalidLife'));
    strict_1.default.throws(() => (0, fixed_asset_depreciation_js_1.depreciationSchedule)({
        ...asset(100n, 0n, 3),
        method: 'decliningBalance',
    }), refusal('fixedAsset.methodUnsupported'));
    strict_1.default.throws(() => (0, fixed_asset_depreciation_js_1.straightLinePeriod)(100n, 3, 4), refusal('fixedAsset.periodOutOfLife'));
});
(0, node_test_1.default)('disposal removes cost and accumulated depreciation and books the difference', () => {
    // Cost 1,000, accumulated 600, sold for 500: gain 100.
    strict_1.default.deepEqual((0, fixed_asset_depreciation_js_1.disposalLines)(100000n, 60000n, 50000n), [
        { account: 'asset', side: 'C', amount: 100000n },
        { account: 'accumulated', side: 'D', amount: 60000n },
        { account: 'proceeds', side: 'D', amount: 50000n },
        { account: 'disposal', side: 'C', amount: 10000n },
    ]);
    // Scrapped with nothing received: loss equals net book value.
    strict_1.default.deepEqual((0, fixed_asset_depreciation_js_1.disposalLines)(100000n, 60000n, 0n), [
        { account: 'asset', side: 'C', amount: 100000n },
        { account: 'accumulated', side: 'D', amount: 60000n },
        { account: 'disposal', side: 'D', amount: 40000n },
    ]);
    for (const [cost, acc, proceeds] of [
        [100n, 0n, 0n],
        [100n, 100n, 0n],
        [100n, 37n, 63n],
        [100n, 37n, 500n],
    ]) {
        const lines = (0, fixed_asset_depreciation_js_1.disposalLines)(cost, acc, proceeds);
        const debit = sum(lines.filter((l) => l.side === 'D').map((l) => l.amount));
        const credit = sum(lines.filter((l) => l.side === 'C').map((l) => l.amount));
        strict_1.default.equal(debit, credit);
    }
    strict_1.default.throws(() => (0, fixed_asset_depreciation_js_1.disposalLines)(100n, 101n, 0n), refusal('fixedAsset.invalidAmounts'));
});
// FIXED-ASSETS-1 review S2: the journal has no general "this entry was
// mirrored" link, so the fixed-asset register enumerates the mirror producers
// (north_star_internal.fixed_asset_entry_stands). A migration that introduces a
// new void or mirror reason code must extend that function and this list.
(0, node_test_1.default)('every journal mirror reason code is one the fixed-asset register knows', () => {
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
        // FIXED-ASSETS-1: the register's own rules, refused by rule id in
        // fixed_asset_entry_stands.
        'fixedAsset.depreciationReversal',
        'openItem.carryInVoid',
        'openItem.void',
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
    const unguarded = [];
    const found = new Set();
    for (const file of (0, node_fs_1.readdirSync)('db/migrations').filter((name) => name.endsWith('.sql')))
        for (const match of (0, node_fs_1.readFileSync)((0, node_path_1.join)('db/migrations', file), 'utf8').matchAll(/'([a-z][A-Za-z]*\.(?:[a-z][A-Za-z]*(?:Void|Mirror|Reverse|Reversal)|void|mirror|reverse|reversal))'/gu))
            found.add(match[1]);
    // MARK-SENT-1 (0243): a refusal's name that ends like a mirror's reason. It
    // is only ever raised, so no journal carries it.
    const raised = 'openItem.sendVoid';
    const sends = (0, node_fs_1.readFileSync)('db/migrations/0243_open_item_sends.sql', 'utf8');
    strict_1.default.equal(sends.split(`'${raised}'`).length, sends.split(`RAISE EXCEPTION '${raised}'`).length);
    strict_1.default.ok(found.delete(raised));
    strict_1.default.deepEqual([...found].sort(), [...known, ...unguarded].sort());
    const stands = (0, node_fs_1.readFileSync)('db/migrations/0191_fixed_asset_register.sql', 'utf8');
    for (const code of known.filter((c) => c.startsWith('openItem.')))
        strict_1.default.ok(stands.includes(`'${code}'`), code);
    strict_1.default.ok(stands.includes("LIKE 'stock.%'"));
    // The rule mirror and the intercompany reversal: the latest definitions of
    // both register functions.
    const ruled = (0, node_fs_1.readFileSync)('db/migrations/0212_intercompany_reversal_asset.sql', 'utf8');
    strict_1.default.ok(ruled.includes('OR north_star_internal.posting_rule_entry_undone(x)') &&
        ruled.includes('CREATE OR REPLACE FUNCTION north_star_internal.fixed_asset_entry_stands'), 'fixed_asset_entry_stands does not know the rule mirror');
    // ASSET-VOID-GUARD-1 stated the guard again.
    const guard = (0, node_fs_1.readFileSync)('db/migrations/0344_asset_void_guard.sql', 'utf8');
    strict_1.default.ok(guard.includes('OR x.entry_id = ruled\n') &&
        guard.includes("'postingRule.reverse', 'intercompany.reversal') THEN"), 'fixed_asset_source_guard does not know the rule mirror');
    strict_1.default.ok(ruled.includes('OR north_star_internal.intercompany_entry_undone(x)') &&
        guard.includes('OR x.entry_id = stepped)'), 'the register functions do not know the intercompany reversal');
    // MADE-COST-1 states `fixed_asset_entry_stands` again, with every clause, and
    // admits one stock entry: that of a piece that became own equipment.
    const own = (0, node_fs_1.readFileSync)('db/migrations/0406_made_cost.sql', 'utf8');
    const again = own.slice(own.indexOf('FUNCTION north_star_internal.fixed_asset_entry_stands(company uuid'));
    const body = again.slice(0, again.indexOf('END $$;'));
    for (const clause of [
        "x.entry_kind = 'reversal' OR x.reverses_entry_id IS NOT NULL",
        "IN ('openItem.void','openItem.carryInVoid')",
        "(coalesce(x.reason_code, '') LIKE 'stock.%'",
        "AND NOT (x.reason_code='stock.ownUse' AND EXISTS (SELECT FROM platform.own_equipment_moves w",
        'OR north_star_internal.posting_rule_entry_undone(x)',
        'OR north_star_internal.intercompany_entry_undone(x)',
    ])
        strict_1.default.ok(body.includes(clause), clause);
    strict_1.default.ok(!own.includes('FUNCTION north_star_internal.fixed_asset_source_guard'));
    // No later migration re-creates either function without these clauses.
    for (const file of (0, node_fs_1.readdirSync)('db/migrations').filter((name) => name.endsWith('.sql') &&
        name > '0212_intercompany_reversal_asset.sql' &&
        name !== '0344_asset_void_guard.sql' &&
        name !== '0406_made_cost.sql')) {
        const later = (0, node_fs_1.readFileSync)((0, node_path_1.join)('db/migrations', file), 'utf8');
        strict_1.default.ok(!/FUNCTION north_star_internal\.fixed_asset_(entry_stands|source_guard)\b/u.test(later), `${file} re-creates a register function after 0212 and 0344`);
    }
    strict_1.default.ok(!guard.includes('fixed_asset_entry_stands(company uuid, entry'));
    strict_1.default.ok(stands.includes("ARRAY['northstar.ledger:role.fixed_asset']"), 'a cost line must be on a fixed-asset-role account');
    const bank = (0, node_fs_1.readFileSync)('db/migrations/0199_bank_reconciliation.sql', 'utf8');
    strict_1.default.ok(bank.includes("a.kind_role_id = 'northstar.ledger:role.cash'"));
    strict_1.default.ok(bank.includes("a.kind_role_id = 'northstar.ledger:role.undeposited_funds'"));
});
