"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-191 (estimate 7 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('SUPPLIER-CREDIT-1: the Price difference account is in the newest starter only, and only the credit for returned goods posts it', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('price-difference', async ({ pool }) => {
        const db = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(db, await (0, migrations_js_1.loadMigrations)('db/migrations'));
            strict_1.default.deepEqual((await db.query("SELECT role_class,normal_balance,control_subledger_id FROM platform.ledger_core_roles WHERE role_id='northstar.ledger:role.purchase_price_variance'")).rows, [
                {
                    role_class: 'expense',
                    normal_balance: 'D',
                    control_subledger_id: null,
                },
            ]);
            // Version 3 is version 2 and one account more.
            strict_1.default.deepEqual((await db.query(`SELECT account_code,kind_role_id,default_label,jurisdiction FROM platform.ledger_chart_starter_accounts WHERE starter_version=3
             EXCEPT SELECT account_code,kind_role_id,default_label,jurisdiction FROM platform.ledger_chart_starter_accounts WHERE starter_version=2`)).rows, [
                {
                    account_code: '5100',
                    kind_role_id: 'northstar.ledger:role.purchase_price_variance',
                    default_label: 'Price difference',
                    jurisdiction: 'CA',
                },
            ]);
            strict_1.default.deepEqual((await db.query(`SELECT starter_version AS version,count(*)::int AS accounts,
                count(*) FILTER (WHERE kind_role_id LIKE '%purchase_price_variance')::int AS difference
               FROM platform.ledger_chart_starter_accounts GROUP BY 1 ORDER BY 1`)).rows, [
                { version: 1, accounts: 32, difference: 0 },
                { version: 2, accounts: 34, difference: 0 },
                { version: 3, accounts: 35, difference: 1 },
            ]);
            // An ordinary bill at another price stays refused: only the plan of a
            // credit for goods sent back, and the check at its commit, name the role.
            // The income statement by shop (0327) names it as well: it only reads the
            // booked amounts and puts these under goods. So does the result a person
            // may read of their own shop (ONE-SHOP-ROLE-1).
            // The books by when money moved (0404, CASH-BASIS-1) read the role too, to
            // put its amounts under goods; every function of that file is STABLE.
            strict_1.default.deepEqual((await db.query("SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('platform','north_star_internal') AND p.prosrc LIKE '%purchase_price_variance%' ORDER BY 1")).rows, [
                { proname: 'ledger_cash_parts' },
                { proname: 'ledger_own_result_lines' },
                { proname: 'ledger_result_page' },
                // 0262 wraps it: the plan's own body stands under this name since.
                { proname: 'open_item_post_credit_plan' },
                { proname: 'supplier_credit_complete' },
            ], 'another database function posts to Price difference');
        }
        finally {
            db.release();
        }
    });
});
