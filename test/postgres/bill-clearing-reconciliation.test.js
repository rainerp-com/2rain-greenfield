"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-590 (estimate 90 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const actual_receipt_books_js_1 = require("../helpers/actual-receipt-books.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const stock_books_fixture_js_1 = require("../helpers/stock-books-fixture.js");
// BILL-CLEARING-RECONCILE-1. Real receipts and a real full reversal are booked
// through the stock adapter. No bill writer exists yet, so every settlement
// here is staged by direct insert inside a rolled-back transaction, and the
// read must report it as unposted, never as balanced relief.
(0, node_test_1.default)('every receipt clearing account reconciles against its journal lines', async () => {
    await (0, document_stock_world_js_1.withStockDocuments)(false, async (w) => {
        const { pool, scope, master } = w;
        const books = await (0, actual_receipt_books_js_1.actualReceiptBooks)(pool, scope);
        const receipts = (0, stock_books_fixture_js_1.stockReceipts)(w, await master('party'));
        const db = await pool.connect();
        try {
            await db.query("SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false)", [scope.t, scope.e]);
            const clearing = (await db.query('SELECT clearing_account FROM platform.stock_accounting_companies WHERE company_id=$1', [agent_world_js_1.COMPANY])).rows[0].clearing_account;
            const reconcile = async (company = agent_world_js_1.COMPANY) => (await db.query('SELECT * FROM north_star_internal.bill_clearing_reconcile($1)', [company])).rows;
            const unmatched = async (company = agent_world_js_1.COMPANY) => (await db.query(`SELECT problem,entry_id,line_number,movement_id,settlement_id,amount_minor::text
               FROM north_star_internal.bill_clearing_unmatched($1)
               ORDER BY problem,amount_minor,settlement_id`, [company])).rows;
            // Independent of the function: the account's credit-positive balance.
            const journal = async () => (await db.query(`SELECT sum(CASE side WHEN 'C' THEN amount ELSE -amount END)::text AS net
               FROM platform.ledger_lines WHERE (tenant_id,environment_id,company_id,account_id)=($1,$2,$3,$4)`, [scope.t, scope.e, agent_world_js_1.COMPANY, clearing])).rows[0].net;
            const row = (values) => ({
                account_id: clearing,
                currency_code: 'CAD',
                ledger_minor: '0',
                opening_minor: '0',
                receipt_minor: '0',
                reversal_minor: '0',
                billed_minor: '0',
                netted_minor: '0',
                unexplained_minor: '0',
                entitlement_minor: '0',
                retired_minor: '0',
                held_minor: '0',
                settled_minor: '0',
                unbilled_minor: '0',
                expected_minor: '0',
                credit_expected_minor: '0',
                difference: '0',
                unmatched_count: '0',
                first_unmatched: null,
                ...values,
            });
            const rollback = async (work) => {
                await db.query('BEGIN');
                try {
                    await work();
                }
                finally {
                    await db.query('ROLLBACK');
                }
            };
            // Private: invoker rights, read-only, no runtime execution.
            strict_1.default.deepEqual((await db.query(`SELECT p.proname,p.prosecdef,p.provolatile,
                 has_function_privilege('north_star_runtime',p.oid,'EXECUTE') AS runtime,
                 has_function_privilege('north_star_module_runtime',p.oid,'EXECUTE') AS module
               FROM pg_proc p WHERE p.pronamespace='north_star_internal'::regnamespace
                 AND p.proname IN ('bill_clearing_line_links','bill_clearing_reconcile','bill_clearing_unmatched') ORDER BY p.proname`)).rows, ['line_links', 'reconcile', 'unmatched'].map((name) => ({
                proname: 'bill_clearing_' + name,
                prosecdef: false,
                provolatile: 's',
                runtime: false,
                module: false,
            })), 'the reconciliation gained authority');
            // Opening state after enrolment: the designated account is listed at
            // zero even with no currency, no line and no entitlement.
            strict_1.default.deepEqual(await reconcile(), [row({ currency_code: null })], 'an idle clearing account was dropped');
            const one = await receipts.receive([{ quantity: '2', unitCost: '4' }], agent_world_js_1.COMPANY);
            strict_1.default.equal(one.result.outcome, 'succeeded');
            const two = await receipts.receive([
                { quantity: '1', unitCost: '5' },
                { quantity: '2', unitCost: '5' },
            ], agent_world_js_1.COMPANY);
            strict_1.default.equal(two.result.outcome, 'succeeded');
            const moved = async (record) => (await db.query(`SELECT movement_id,original_entry_id,original_line_number,amount_minor::text
               FROM platform.stock_clearing_entitlements WHERE source_record_id=$1
               ORDER BY original_line_number`, [record])).rows;
            const [a] = await moved(one.receipt);
            const lines = await moved(two.receipt);
            const b1 = lines.find((l) => l.amount_minor === '500');
            const b2 = lines.find((l) => l.amount_minor === '1000');
            strict_1.default.ok(a && b1 && b2 && lines.length === 2);
            strict_1.default.equal(a.amount_minor, '800');
            strict_1.default.equal(await journal(), '2300');
            const received = row({
                ledger_minor: '2300',
                receipt_minor: '2300',
                entitlement_minor: '2300',
                unbilled_minor: '2300',
                expected_minor: '2300',
            });
            strict_1.default.deepEqual(await reconcile(), [received], 'the receipt credits did not reconcile');
            strict_1.default.deepEqual(await unmatched(), []);
            const mirror = await receipts.reversal(one, [{ orderLine: 0, movement: a.movement_id, quantity: '-2' }], agent_world_js_1.COMPANY);
            strict_1.default.equal((await receipts.submit(mirror)).outcome, 'succeeded');
            strict_1.default.equal(await journal(), '1500');
            const reversed = row({
                ledger_minor: '1500',
                receipt_minor: '2300',
                reversal_minor: '-800',
                entitlement_minor: '2300',
                retired_minor: '800',
                unbilled_minor: '1500',
                expected_minor: '1500',
            });
            strict_1.default.deepEqual(await reconcile(), [reversed], 'the full receipt reversal did not net its credit');
            strict_1.default.deepEqual(await unmatched(), []);
            // Staged bills cannot commit (0174 bill_claim_posted). Partial, full
            // and void settlements show as unposted and as a difference.
            await rollback(async () => {
                const claim = async (voiding = false) => {
                    const id = (0, node_crypto_1.randomUUID)();
                    await db.query(`INSERT INTO platform.bill_clearing_claims
                (tenant_id,environment_id,company_id,claim_id,entity_id,record_id,reason_code,
                 grant_id,release_id,original_entry_id,inputs_digest)
               SELECT $1,$2,$3,$4,'test.bill',$5,$6,gen_random_uuid(),release_id,$7,repeat('0',64)
               FROM platform.stock_accounting_companies WHERE company_id=$3`, [
                        scope.t,
                        scope.e,
                        agent_world_js_1.COMPANY,
                        id,
                        voiding ? billRecord : (0, node_crypto_1.randomUUID)(),
                        voiding ? 'openItem.void' : 'openItem.issue',
                        voiding ? (0, node_crypto_1.randomUUID)() : null,
                    ]);
                    return id;
                };
                const billRecord = (0, node_crypto_1.randomUUID)();
                const settle = async (claimId, movement, line, units, cents, reverse = null) => {
                    const id = (0, node_crypto_1.randomUUID)();
                    await db.query(`INSERT INTO platform.bill_clearing_settlements
                (tenant_id,environment_id,company_id,claim_id,settlement_id,movement_id,bill_line_id,
                 currency_code,quantity,clearing_minor,line_cost_minor,price_variance_minor,
                 tax_variance_minor,reversal_of)
               VALUES ($1,$2,$3,$4,$5,$6,$7,'CAD',$8,$9,$9,0,0,$10)`, [
                        scope.t,
                        scope.e,
                        agent_world_js_1.COMPANY,
                        claimId,
                        id,
                        movement,
                        line,
                        units,
                        cents,
                        reverse,
                    ]);
                    return id;
                };
                const issue = (0, node_crypto_1.randomUUID)();
                await db.query(`INSERT INTO platform.bill_clearing_claims
              (tenant_id,environment_id,company_id,claim_id,entity_id,record_id,reason_code,
               grant_id,release_id,inputs_digest)
             SELECT $1,$2,$3,$4,'test.bill',$5,'openItem.issue',gen_random_uuid(),release_id,repeat('0',64)
             FROM platform.stock_accounting_companies WHERE company_id=$3`, [scope.t, scope.e, agent_world_js_1.COMPANY, issue, billRecord]);
                const partialLine = (0, node_crypto_1.randomUUID)();
                const partial = await settle(issue, b2.movement_id, partialLine, '1', 500);
                strict_1.default.deepEqual(await reconcile(), [
                    {
                        ...reversed,
                        settled_minor: '500',
                        unbilled_minor: '1000',
                        expected_minor: '1000',
                        difference: '500',
                        unmatched_count: '1',
                        first_unmatched: 'unpostedSettlement:' + partial,
                    },
                ], 'a staged partial bill reconciled without a journal');
                const full = await settle(issue, b1.movement_id, (0, node_crypto_1.randomUUID)(), '1', 500);
                const rest = await settle(issue, b2.movement_id, (0, node_crypto_1.randomUUID)(), '1', 500);
                const settledAll = await reconcile();
                strict_1.default.deepEqual(settledAll, [
                    {
                        ...reversed,
                        settled_minor: '1500',
                        unbilled_minor: '0',
                        expected_minor: '0',
                        difference: '1500',
                        unmatched_count: '3',
                        first_unmatched: settledAll[0].first_unmatched,
                    },
                ], 'a staged full bill reconciled without a journal');
                strict_1.default.deepEqual((await unmatched()).map((p) => [
                    p.problem,
                    p.settlement_id,
                    p.amount_minor,
                ]), [partial, full, rest]
                    .map((id) => ['unpostedSettlement', id, '-500'])
                    .sort((x, y) => (x[1] < y[1] ? -1 : 1)), 'an unposted settlement was dropped');
                // A void negates the stored split. The net settles 1000 again.
                const voiding = await claim(true);
                await settle(voiding, b2.movement_id, partialLine, '-1', -500, partial);
                const voided = await reconcile();
                strict_1.default.deepEqual([
                    voided[0].settled_minor,
                    voided[0].unbilled_minor,
                    voided[0].difference,
                    voided[0].unmatched_count,
                ], ['1000', '500', '1000', '4'], 'a staged void did not net its original or was dropped');
                // The schema itself refuses a second split of one bill line.
                await db.query('SAVEPOINT duplicate');
                await strict_1.default.rejects(settle(issue, b1.movement_id, partialLine, '1', 1), /bill_clearing_settlements/u, 'a bill line settled twice');
                await db.query('ROLLBACK TO SAVEPOINT duplicate');
            });
            strict_1.default.deepEqual(await reconcile(), [reversed]);
            // Damage controls inside a rollback, with triggers off as owner.
            const damaged = async (sql, params, check) => rollback(async () => {
                await db.query('SET LOCAL session_replication_role = replica');
                await db.query(sql, params);
                check(await reconcile());
            });
            const receiptLine = [scope.t, scope.e, b2.original_entry_id];
            await damaged(`UPDATE platform.ledger_lines SET amount=amount+1
           WHERE (tenant_id,environment_id,entry_id,line_number)=($1,$2,$3,$4)`, [...receiptLine, b2.original_line_number], (rows) => {
                strict_1.default.deepEqual(rows, [
                    {
                        ...reversed,
                        ledger_minor: '1501',
                        receipt_minor: '1300',
                        unexplained_minor: '1001',
                        difference: '1',
                        unmatched_count: '2',
                        first_unmatched: 'missingReceiptLine:' + b2.movement_id,
                    },
                ], 'a changed receipt credit kept its link');
            });
            await damaged(`DELETE FROM platform.ledger_lines
           WHERE (tenant_id,environment_id,entry_id,line_number)=($1,$2,$3,$4)`, [...receiptLine, b1.original_line_number], (rows) => {
                strict_1.default.deepEqual(rows, [
                    {
                        ...reversed,
                        ledger_minor: '1000',
                        receipt_minor: '1800',
                        difference: '-500',
                        unmatched_count: '1',
                        first_unmatched: 'missingReceiptLine:' + b1.movement_id,
                    },
                ], 'a missing receipt credit was dropped');
            });
            // A duplicate credit for one entitlement is unexplained, not absorbed.
            await damaged(`INSERT INTO platform.ledger_lines
             (tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,
              qualifier,side,currency_code,amount)
           SELECT tenant_id,environment_id,entry_id,99,company_id,account_id,role_id,
              qualifier,side,currency_code,amount
           FROM platform.ledger_lines
           WHERE (tenant_id,environment_id,entry_id,line_number)=($1,$2,$3,$4)`, [...receiptLine, b1.original_line_number], (rows) => {
                strict_1.default.deepEqual(rows, [
                    {
                        ...reversed,
                        ledger_minor: '2000',
                        unexplained_minor: '500',
                        difference: '500',
                        unmatched_count: '1',
                        first_unmatched: 'unexplainedLine:' + b2.original_entry_id,
                    },
                ], 'a duplicate receipt credit was absorbed');
            });
            // A reversal debit that no longer mirrors the entitlement.
            const retired = (await db.query('SELECT reversal_entry_id AS entry FROM platform.stock_clearing_retirements WHERE movement_id=$1', [a.movement_id])).rows[0].entry;
            await damaged(`UPDATE platform.ledger_lines SET amount=amount-1
           WHERE (tenant_id,environment_id,entry_id,line_number)=($1,$2,$3,$4)`, [scope.t, scope.e, retired, a.original_line_number], (rows) => {
                strict_1.default.deepEqual(rows, [
                    {
                        ...reversed,
                        ledger_minor: '1501',
                        reversal_minor: '0',
                        unexplained_minor: '-799',
                        difference: '1',
                        unmatched_count: '2',
                        first_unmatched: 'missingReversalLine:' + a.movement_id,
                    },
                ], 'a changed reversal debit kept its link');
            });
            // The schema refuses a second entitlement for one journal line, even
            // for a movement that has none.
            const spare = (await db.query('SELECT reversal_movement_id AS id FROM platform.stock_clearing_retirements WHERE movement_id=$1', [a.movement_id])).rows[0].id;
            await rollback(async () => {
                await strict_1.default.rejects(db.query(`INSERT INTO platform.stock_clearing_entitlements
                 SELECT tenant_id,environment_id,company_id,$2,transaction_id,original_entry_id,
                   original_line_number,clearing_account_id,currency_code,amount_minor,quantity,item_id,
                   base_unit_id,source_entity_id,source_record_id,source_line_id
                 FROM platform.stock_clearing_entitlements WHERE movement_id=$1`, [b1.movement_id, spare]), /duplicate key value violates unique constraint "stock_clearing_entitlements_tenant_id_environment_id_origin_key"/u, 'one journal line backed two entitlements');
            });
            // Cross-scope: another enrolled company, another environment and an
            // unknown company never contribute rows.
            await rollback(async () => {
                const other = (0, node_crypto_1.randomUUID)();
                const [asset, credit] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
                await db.query('SELECT north_star_internal.ledger_provision_company($1)', [other]);
                await db.query("SELECT north_star_internal.ledger_set_books_start($1,'2020-01-01')", [other]);
                for (const [id, code, role] of [
                    [asset, '1200', 'inventory_asset'],
                    [credit, '2100', 'accrued_liability'],
                ])
                    await db.query('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$3,true)', [other, id, code, 'northstar.ledger:role.' + role]);
                // The fixture has no second stock legal entity, so designate the
                // other company's accounts directly as owner inside this rollback.
                await db.query('INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4),($1,$2,$3,$5)', [scope.t, scope.e, other, asset, credit]);
                await db.query(`INSERT INTO platform.stock_accounting_companies
               SELECT tenant_id,environment_id,$1::uuid,$2::uuid,$3::uuid,release_id
               FROM platform.stock_accounting_companies WHERE company_id=$4`, [other, asset, credit, agent_world_js_1.COMPANY]);
                strict_1.default.deepEqual(await reconcile(), [reversed], 'another company leaked into the reconciliation');
                strict_1.default.deepEqual(await reconcile(other), [{ ...row({ currency_code: null }), account_id: credit }], 'the other company lost its own idle clearing account');
            });
            strict_1.default.deepEqual(await reconcile((0, node_crypto_1.randomUUID)()), []);
            await rollback(async () => {
                await db.query("SELECT set_config('north_star.environment_id',$1,true)", [(0, node_crypto_1.randomUUID)()]);
                strict_1.default.deepEqual(await reconcile(), [], 'another environment read this company');
            });
            // A reversal on a closed day retires the credit at once and holds its
            // journal. The credit stays on the books and is reported as held.
            await books.close();
            const late = await receipts.reversal(two, [
                { orderLine: 0, movement: b1.movement_id, quantity: '-1' },
                { orderLine: 1, movement: b2.movement_id, quantity: '-2' },
            ], agent_world_js_1.COMPANY);
            const held = await receipts.submit(late);
            strict_1.default.equal(held.outcome, 'succeeded', JSON.stringify(held));
            strict_1.default.equal(await journal(), '1500');
            strict_1.default.deepEqual(await reconcile(), [
                {
                    ...reversed,
                    held_minor: '1500',
                    unbilled_minor: '0',
                },
            ], 'a held reversal was booked or dropped');
            strict_1.default.deepEqual(await unmatched(), []);
        }
        finally {
            db.release();
        }
    }, false, 'enrol');
});
