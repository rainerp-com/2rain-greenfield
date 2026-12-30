"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-250 (estimate 84 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:timers/promises");
const node_test_1 = __importDefault(require("node:test"));
const node_crypto_1 = require("node:crypto");
const published_posting_requirements_js_1 = require("../../packages/customization/src/published-posting-requirements.js");
const published_stock_books_facts_js_1 = require("../../packages/postgres-provider/src/published-stock-books-facts.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const actual_receipt_books_js_1 = require("../helpers/actual-receipt-books.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const stock_books_fixture_js_1 = require("../helpers/stock-books-fixture.js");
async function waitForBlock(db, check, values, pending, why) {
    let done = false;
    const finish = () => {
        done = true;
    };
    void pending.then(finish, finish);
    for (let i = 0; i < 10000 && !done; i++) {
        await db.query('SELECT pg_stat_clear_snapshot()');
        const row = (await db.query(check, values)).rows[0];
        if (row)
            return row.pid;
        await (0, promises_1.setImmediate)();
    }
    strict_1.default.fail(why);
}
// BUILDER-BOOKS-FACTS-LIVE-1: the stock books facts read, run on the real
// schema inside the fixture's own trusted scoped transaction, before and
// after the fixture's enrolment. Read-only: every transaction rolls back.
async function checkBooksFacts(pool, scope, configured) {
    const role = (name) => 'northstar.ledger:role.' + name;
    const receiptPost = 'northstar.app:operation.goods_receipt_post';
    const other = (0, node_crypto_1.randomUUID)();
    const scoped = async (work, as) => {
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)", [scope.t, scope.e]);
            if (as)
                await db.query('SET LOCAL ROLE ' + as);
            return await work(db);
        }
        finally {
            await db.query('ROLLBACK').catch(() => undefined);
            db.release();
        }
    };
    await scoped(async (db) => {
        const releaseId = (await db.query('SELECT release_id AS r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)', [scope.t, scope.e])).rows[0].r;
        const read = await (0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(db, {
            companyId: agent_world_js_1.COMPANY,
            releaseId,
        });
        strict_1.default.ok(read.kind === 'facts', JSON.stringify(read));
        // Independent stored facts, read directly from the same snapshot.
        const enrolled = (await db.query(`SELECT asset_account AS asset,clearing_account AS clearing FROM platform.stock_accounting_companies
          WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, [scope.t, scope.e, agent_world_js_1.COMPANY])).rows;
        const accounts = (await db.query(`SELECT company_id AS "companyId",account_id AS "accountId",kind_role_id AS "kindRoleId",active
           FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)
            AND account_id=ANY($4::uuid[]) ORDER BY account_id`, [
            scope.t,
            scope.e,
            agent_world_js_1.COMPANY,
            enrolled.flatMap((e) => [e.asset, e.clearing]),
        ])).rows;
        const currencies = (await db.query('SELECT currency_code AS c FROM platform.ledger_currencies ORDER BY currency_code')).rows.map((x) => x.c);
        const cost = await db.query('SELECT FROM platform.stock_cost_of_sales_accounts WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [scope.t, scope.e, agent_world_js_1.COMPANY]);
        const routes = await db.query('SELECT FROM platform.stock_document_routes WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)', [scope.t, scope.e, agent_world_js_1.COMPANY]);
        strict_1.default.equal(enrolled.length, configured ? 1 : 0);
        strict_1.default.deepEqual([cost.rowCount, routes.rowCount], [0, 0], 'the fixture designated cost of sales or a document route');
        strict_1.default.deepEqual(read.facts, {
            companyId: agent_world_js_1.COMPANY,
            releaseId,
            enrolment: configured
                ? {
                    assetAccountId: enrolled[0].asset,
                    clearingAccountId: enrolled[0].clearing,
                }
                : null,
            costOfSalesAccountId: null,
            enabledOperationIds: [],
            accounts,
            currencies,
        }, 'the books facts read differed from the stored facts');
        strict_1.default.ok(currencies.includes('CAD'), 'the books do not know CAD');
        if (configured)
            strict_1.default.deepEqual(accounts.map((a) => [a.accountId, a.kindRoleId, a.active]), [
                [enrolled[0].asset, role('inventory_asset'), true],
                [enrolled[0].clearing, role('accrued_liability'), true],
                // Lower-case uuid text sorts as PostgreSQL orders uuids.
            ].sort((x, y) => (String(x[0]) < String(y[0]) ? -1 : 1)), 'the enrolled accounts were not read with their stored roles');
        else
            strict_1.default.deepEqual(accounts, []);
        // The verified release's own catalog is the route evidence: the receipt
        // posts through its legacy binding, which needs no document route row.
        const catalog = {
            releaseId,
            operations: (await db.query("SELECT north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.operation-catalog') AS p", [releaseId])).rows[0].p.operations,
        };
        const ask = {
            companyId: agent_world_js_1.COMPANY,
            operationId: receiptPost,
            currency: 'CAD',
        };
        const plan = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, read.facts, ask);
        strict_1.default.ok(plan.kind === 'setup', JSON.stringify(plan));
        strict_1.default.deepEqual([plan.binding, plan.effect, plan.ready, plan.findings], ['stockAccounting/v1', 'receipt', configured, []], 'the read facts did not plan the published receipt');
        strict_1.default.deepEqual(plan.requirements.map((x) => [x.slot, x.status, x.accountId]), configured
            ? [
                ['inventoryAsset', 'ready', enrolled[0].asset],
                ['receiptClearing', 'ready', enrolled[0].clearing],
            ]
            : [
                ['inventoryAsset', 'missing', null],
                ['receiptClearing', 'missing', null],
            ], 'unconfigured and configured setup were not told apart');
        // Another company's facts never count here, and this company's never
        // count for another.
        const foreign = await (0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(db, {
            companyId: other,
            releaseId,
        });
        strict_1.default.ok(foreign.kind === 'facts');
        strict_1.default.deepEqual([foreign.facts.enrolment, foreign.facts.accounts], [null, []], "another company's read returned this company's mapping");
        const crossed = (0, published_posting_requirements_js_1.planPostingSetup)(catalog, read.facts, {
            ...ask,
            companyId: other,
        });
        strict_1.default.ok(crossed.kind === 'setup');
        strict_1.default.deepEqual([crossed.ready, crossed.findings], [
            false,
            [
                { kind: 'wrongCompany', mappedCompanyId: agent_world_js_1.COMPANY },
                { kind: 'currencyUnverified', currency: 'CAD' },
            ],
        ], "this company's facts satisfied another company");
    });
    // A restricted caller cannot use the private tables, through this read or
    // directly. The refusal comes from the database itself.
    const tables = [
        'stock_accounting_companies',
        'stock_cost_of_sales_accounts',
        'stock_document_routes',
        'ledger_accounts',
        'ledger_currencies',
    ];
    const roles = [
        'north_star_runtime',
        'north_star_module_runtime',
        'north_star_approval_issuer',
    ];
    strict_1.default.deepEqual((await pool.query(`SELECT r.rolname,t FROM pg_roles r CROSS JOIN unnest($1::text[]) t
          WHERE r.rolname=ANY($2) AND has_table_privilege(r.oid,'platform.'||t,'SELECT')`, [tables, roles])).rows, [], 'a restricted role may read a private books table');
    for (const as of ['north_star_runtime', 'north_star_module_runtime']) {
        const refused = await scoped((db) => (0, published_stock_books_facts_js_1.readPublishedStockBooksFacts)(db, {
            companyId: agent_world_js_1.COMPANY,
            releaseId: (0, node_crypto_1.randomUUID)(),
        }), as);
        strict_1.default.ok(refused.kind === 'unavailable' && refused.reason === 'restricted', as + ' read the private books tables: ' + JSON.stringify(refused));
        strict_1.default.match(refused.restriction ?? '', /permission denied/u);
    }
}
(0, node_test_1.default)('a locked bill read waits for the earlier receipt reversal and sees its retirement', async () => {
    await (0, document_stock_world_js_1.withStockDocuments)(false, async (w) => {
        const { pool, scope, master } = w;
        await checkBooksFacts(pool, scope, false);
        await (0, actual_receipt_books_js_1.actualReceiptBooks)(pool, scope);
        const books = (0, stock_books_fixture_js_1.stockReceipts)(w, await master('party'));
        const receipt = await books.receive([
            { quantity: '2', unitCost: '4' },
            { quantity: '2', unitCost: '4' },
        ], agent_world_js_1.COMPANY);
        strict_1.default.equal(receipt.result.outcome, 'succeeded');
        await checkBooksFacts(pool, scope, true);
        const db = await pool.connect();
        const bill = await pool.connect();
        try {
            strict_1.default.deepEqual((await db.query(`SELECT rolname FROM pg_roles
           WHERE rolname IN ('north_star_runtime','north_star_module_runtime')
             AND has_function_privilege(oid,'north_star_internal.bill_lock_receipts(uuid,text,uuid[])','EXECUTE')`)).rows, [], 'a runtime role could call the private credit lock');
            const credits = (await db.query('SELECT movement_id,source_line_id,clearing_account_id FROM platform.stock_clearing_entitlements WHERE source_record_id=$1 ORDER BY movement_id', [receipt.receipt])).rows;
            strict_1.default.equal(credits.length, 2);
            const ids = credits.map((r) => r.movement_id);
            const mirror = await books.reversal(receipt, credits.map((r) => ({
                orderLine: receipt.receiptLines.indexOf(r.source_line_id),
                movement: r.movement_id,
                quantity: '-2',
            })), agent_world_js_1.COMPANY);
            const start = async () => {
                await bill.query('BEGIN');
                return (await bill.query(`SELECT pg_backend_pid() AS pid,set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)`, [scope.t, scope.e])).rows[0].pid;
            };
            const read = () => bill.query(`SELECT movement_id,clearing_account_id,open_quantity::integer AS units,open_minor::text AS cents
 FROM north_star_internal.bill_lock_receipts($1,'CAD',$2)`, [agent_world_js_1.COMPANY, [...ids].reverse()]);
            await start();
            strict_1.default.deepEqual((await read()).rows, credits.map(({ movement_id, clearing_account_id }) => ({
                movement_id,
                clearing_account_id,
                units: 2,
                cents: '800',
            })), 'the locked read lost the original clearing account or balance');
            for (const id of ids) {
                await strict_1.default.rejects(db.query('SELECT FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR KEY SHARE NOWAIT', [id]), { code: '55P03' }, 'the bill did not hold every receipt for update');
            }
            await bill.query('ROLLBACK');
            // Observe lock order independently. With only the higher credit held,
            // a blocked reader must already own the lower one. Blocker identity
            // alone cannot distinguish which credit the reader requested first.
            const observer = await start();
            await db.query('BEGIN');
            await db.query('SELECT FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR UPDATE', [ids[1]]);
            const ordered = read();
            try {
                await waitForBlock(db, 'SELECT $1::int AS pid WHERE pg_backend_pid()=ANY(pg_blocking_pids($1))', [observer], ordered, 'the bill did not wait for the higher movement');
                await strict_1.default.rejects(db.query('SELECT FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR KEY SHARE NOWAIT', [ids[0]]), { code: '55P03' }, 'the bill had not locked the lower movement before waiting');
            }
            finally {
                await db.query('ROLLBACK');
                await ordered.catch(() => undefined);
                await bill.query('ROLLBACK');
            }
            strict_1.default.equal((await ordered).rowCount, 2);
            await bill.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
            await strict_1.default.rejects(read(), /billClaim[.]freshReadRequired/u, 'the bill accepted a stale transaction snapshot');
            await bill.query('ROLLBACK');
            const reader = await start();
            // Stop the real mirror on the second credit after it has locked the first.
            // The bill asks in reverse order. It must wait on the mirror, not this barrier.
            await db.query('BEGIN');
            await db.query('SELECT FROM platform.stock_clearing_entitlements WHERE movement_id=$1 FOR NO KEY UPDATE', [ids[1]]);
            const posting = books.submit(mirror);
            let incoming;
            try {
                const writer = await waitForBlock(db, 'SELECT pid FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))', [], posting, 'the reversal did not reach its second credit');
                incoming = read();
                await waitForBlock(db, `SELECT $1::int AS pid WHERE $2::int=ANY(pg_blocking_pids($1)) AND NOT pg_backend_pid()=ANY(pg_blocking_pids($1))`, [reader, writer], incoming, 'the bill did not wait on the real reversal');
            }
            finally {
                await db.query('ROLLBACK');
                await posting.catch(() => undefined);
                if (incoming)
                    await incoming.catch(() => undefined);
            }
            const result = await posting;
            strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
            await strict_1.default.rejects(incoming, /billClaim[.]entitlementUnavailable/u, 'the waiting bill read a retired receipt');
            strict_1.default.equal((await db.query('SELECT FROM platform.stock_clearing_retirements WHERE movement_id=ANY($1)', [ids])).rowCount, 2);
        }
        finally {
            await db.query('ROLLBACK').catch(() => undefined);
            await bill.query('ROLLBACK').catch(() => undefined);
            db.release();
            bill.release();
        }
    }, false, 'enrol');
});
