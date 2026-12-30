"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-242 (estimate 80 s)
/**
 * BOOKS-REPORT-1 on PostgreSQL: the cash flow statement as a report a company
 * made on the general form, beside its journal entries: 1,000.00 at the start; customers 300.00
 * in, suppliers 175.00 out, rent 100.00 out, and 400.00 from one own account to
 * another: 25.00 of movement and 1,025.00 at the end. What cannot be sorted
 * stands under its own name; a void is taken off where it stood; another
 * company's money is not here.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const REPORT = (0, source_report_designs_js_1.cashFlowReport)();
(0, node_test_1.default)('BOOKS-REPORT-1: money in and out by kind ties to what the accounts hold', { timeout: 900_000 }, async (t) => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('cash-flow', [(0, monthly_books_world_js_1.supplierTypes)(), REPORT], async (w) => {
        /** One entry by the ledger's one writer, dated a day of this month's
         * predecessor or before it. */
        const write = (day, lines, currency = 'CAD', company = agent_world_js_1.COMPANY) => w.asOwner(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,$4,$5,$6,NULL)`, [
            w.releaseId,
            company,
            JSON.stringify({ civil: day }),
            currency,
            JSON.stringify(lines.map(([code, side, amount]) => ({
                accountId: w.accounts.get(`${company} ${code}`),
                side,
                amount,
            }))),
            { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
        ]);
        const inside = (0, monthly_books_world_js_1.firstOf)(-1);
        const before = (0, monthly_books_world_js_1.firstOf)(-2);
        const last = new Date(Date.parse((0, monthly_books_world_js_1.firstOf)(0)) - 86_400_000)
            .toISOString()
            .slice(0, 10);
        const page = (from = inside, through = last, company = agent_world_js_1.COMPANY) => w.visit((0, source_report_designs_js_1.booksReportUrl)(w.app.baseUrl, REPORT, company, { from, through }));
        const rows = (html) => [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
            .map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, c]) => (0, visible_text_js_1.withoutTags)(c)))
            .filter((cells) => cells.length);
        await write(before, [
            ['1010', 'D', 100000],
            ['3000', 'C', 100000],
        ]);
        await write(inside, [
            ['1050', 'D', 30000],
            ['4000', 'C', 30000],
        ]);
        await write(inside, [
            ['6000', 'D', 10000],
            ['1010', 'C', 10000],
        ]);
        // Banked later, and moved between own accounts: nothing came or went.
        await write(inside, [
            ['1010', 'D', 30000],
            ['1050', 'C', 30000],
        ]);
        await write(inside, [
            ['1000', 'D', 40000],
            ['1010', 'C', 40000],
        ]);
        const supplier = await w.supplier('Supplier A');
        const bank = w.accounts.get(`${agent_world_js_1.COMPANY} 1010`);
        const paid = async (amount, date) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const own = (local) => `${monthly_books_world_js_1.NS}:field.custom_office_payment_${local}`;
            const made = await w.world.invoke('custom_office_payment_create', {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [own('name')]: 'Paid',
                    [own('currency')]: 'CAD',
                    [own('document_date')]: date,
                    [own('amount')]: amount,
                },
                relations: {
                    [`${monthly_books_world_js_1.NS}:relation.custom_office_payment_supplier`]: supplier,
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded');
            await w.issue('custom_office_payment', recordId, bank);
            return recordId;
        };
        await paid('175', inside);
        await t.test('opening plus movement is closing, and a transfer is nothing', async () => {
            const flow = await page();
            strict_1.default.equal(flow.status, 200, flow.text.slice(0, 500));
            strict_1.default.deepEqual(rows(flow.html), [
                ['Customers and sales', '300.00', '0.00', '300.00'],
                ['Suppliers and costs owed', '0.00', '175.00', '-175.00'],
                ['Costs paid directly', '0.00', '100.00', '-100.00'],
                ['Movement', '300.00', '275.00', '25.00'],
                ['1000 Till', '0.00', '400.00', '400.00'],
                ['1010 Bank', '1,000.00', '-375.00', '625.00'],
                ['1050 Undeposited funds', '0.00', '0.00', '0.00'],
                ['Together', '1,000.00', '25.00', '1,025.00'],
            ], 'the statement is not the one worked out by hand');
            strict_1.default.match(flow.text, /1,000\.00 at the start, plus 25\.00 of movement\. At the end there is 1,025\.00, the same\./u);
            const company = await w.visit(w.listUrl('bookkeeping_draft'));
            strict_1.default.match(company.text, /Cash flow statement/u);
        });
        await t.test('an entry for several kinds is not sorted; one side by side is, each by its own amount', async () => {
            // 80.00 left the bank: rent 100.00, of which 20.00 was borrowed.
            await write(inside, [
                ['6000', 'D', 10000],
                ['2500', 'C', 2000],
                ['1010', 'C', 8000],
            ]);
            // Rent and a loan repaid in one payment: both went out.
            await write(inside, [
                ['6000', 'D', 700],
                ['2500', 'D', 300],
                ['1010', 'C', 1000],
            ]);
            // Moved between own accounts, less the bank's fee.
            await write(inside, [
                ['1000', 'D', 4900],
                ['6100', 'D', 100],
                ['1010', 'C', 5000],
            ]);
            const flow = await page();
            const said = rows(flow.html);
            strict_1.default.deepEqual(said.slice(0, 6), [
                ['Customers and sales', '300.00', '0.00', '300.00'],
                ['Suppliers and costs owed', '0.00', '175.00', '-175.00'],
                ['Costs paid directly', '0.00', '108.00', '-108.00'],
                ['Loans', '0.00', '3.00', '-3.00'],
                ['Not sorted', '0.00', '80.00', '-80.00'],
                ['Movement', '300.00', '366.00', '-66.00'],
            ], 'an entry for several kinds was sorted');
            strict_1.default.deepEqual(said.at(-1), [
                'Together',
                '1,000.00',
                '-66.00',
                '934.00',
            ]);
            strict_1.default.match(flow.text, /Journal entry 7 of .*: CAD -80\.00/u);
            strict_1.default.doesNotMatch(flow.text, /not listed/u);
        });
        await t.test('a voided payment is taken off where it stood', async () => {
            const recordId = await paid('60', inside);
            strict_1.default.deepEqual(rows((await page()).html)[1], ['Suppliers and costs owed', '0.00', '235.00', '-235.00'], 'the payment does not stand where it was made');
            const gone = await w.world.invoke('custom_office_payment_action_void', { recordId, expectedRevision: 2, arguments: {} });
            strict_1.default.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            const [entry] = await w.asOwner('SELECT accounting_date::text AS day FROM platform.ledger_entries ORDER BY entry_number DESC LIMIT 1');
            const flow = await page(inside, entry.day);
            strict_1.default.deepEqual(rows(flow.html)[1], ['Suppliers and costs owed', '0.00', '175.00', '-175.00'], 'a voided payment still counts as money out');
            strict_1.default.match(flow.text, /, the same\./u);
            strict_1.default.equal((await w.documents(monthly_books_world_js_1.PAYMENT_TYPE)).filter((p) => p.state === 'void').length, 1);
        });
        await t.test('another currency stands apart; another company is not here', async () => {
            await write(inside, [
                ['1010', 'D', 5000],
                ['4000', 'C', 5000],
            ], 'USD');
            const other = (0, node_crypto_1.randomUUID)();
            const made = await w.world.invoke('legal_entity_create', {
                recordId: other,
                relations: {},
                values: {
                    [`${monthly_books_world_js_1.NS}:field.legal_entity_code`]: 'SECOND',
                    [`${monthly_books_world_js_1.NS}:field.legal_entity_name`]: 'Second company',
                    [`${monthly_books_world_js_1.NS}:field.legal_entity_is_default`]: false,
                    [`${monthly_books_world_js_1.NS}:field.legal_entity_status`]: `${monthly_books_world_js_1.NS}:option.legal_entity_status_active`,
                },
            });
            strict_1.default.equal(made.outcome, 'succeeded');
            await w.openBooks(other);
            await write(inside, [
                ['1010', 'D', 999900],
                ['4000', 'C', 999900],
            ], 'CAD', other);
            const flow = await page();
            strict_1.default.match(flow.text, /Cash flow statement, USD/u);
            strict_1.default.deepEqual(rows(flow.html).at(-1), [
                'Together',
                '0.00',
                '50.00',
                '50.00',
            ]);
            strict_1.default.doesNotMatch(flow.text, /9,999/u);
            // Fifty more for several kinds: 51 in all, and one is not listed.
            for (let n = 0; n < 50; n += 1)
                await write(inside, [
                    ['6000', 'D', 200],
                    ['2500', 'C', 100],
                    ['1010', 'C', 100],
                ]);
            strict_1.default.match((await page()).text, /the first 50 of 51: 1 more is counted above and not listed/u, 'the entries that are not listed are not counted');
            const theirs = await page(inside, last, other);
            strict_1.default.match(theirs.text, /9,999\.00/u);
        });
        await t.test('who may not read the books reads nothing', async () => {
            // A day that cannot be; one before the first moves it (NEW-YEAR-1).
            strict_1.default.equal((await page('2026-02-30', inside)).status, 422);
            strict_1.default.match((await page(last, inside)).text, /It was moved to/u);
            await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = transaction_timestamp()
              WHERE tenant_id = $1 AND permission_id = 'northstar.ledger:permission.journal_read' AND revoked_at IS NULL`, [w.tenantId]);
            await w.pool.query('UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1 WHERE tenant_id = $1', [w.tenantId]);
            const none = await page();
            strict_1.default.doesNotMatch(none.text, /300\.00|Movement/u, 'the books were read without the right to');
            strict_1.default.match(none.text, /you may not read it/u);
        });
    });
});
