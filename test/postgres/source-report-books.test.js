"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-242 (estimate 90 s)
/**
 * BOOKS-REPORT-1 on PostgreSQL: reports on the posted books that a company
 * makes itself. A year of a normal company is added up in the database and
 * never refused for its size; an income statement made on the form is the
 * ledger's own; the application's right to the statements is asked beside the
 * engine's; a name somebody may not read is said and its amount stays; another
 * company's lines are not here.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const books_sources_js_1 = require("../../packages/canonical-model/src/books-sources.js");
const engine_source_reads_js_1 = require("../../packages/postgres-provider/src/engine-source-reads.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const LIST = `${monthly_books_world_js_1.NS}:surface.bookkeeping_draft_list`;
const LINES = { reads: 'northstar.ledger:source.posted_lines' };
const kindLine = (i, name, answers) => ({
    [`line${String(i)}.label`]: name,
    [`line${String(i)}.when0.column`]: books_sources_js_1.BOOKS_COLUMNS.group,
    [`line${String(i)}.when0.answers`]: answers,
});
const INCOME = (0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_world_js_1.baseAuthored)(), LIST, LINES, {
    label: 'Our income statement',
    'keep0.column': books_sources_js_1.BOOKS_COLUMNS.group,
    'keep0.answers': 'Income, Cost of sales, Operating expenses, Other income, Other costs',
    rows: 'lines',
    ...kindLine(0, 'Sales', 'Income'),
    'line0.turned': 'on',
    ...kindLine(1, 'Costs of running', 'Operating expenses'),
    'line2.label': 'Result',
    'line2.adds': 'Sales, Costs of running',
    'line2.turned': 'on',
    'figure0.column': books_sources_js_1.BOOKS_COLUMNS.net,
    'figure0.label': 'Amount',
    total: '',
    compare: 'before',
});
// The supplier's name is a column once a type of the company has suppliers.
const PARTIES = (0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_world_js_1.booksAuthored)([(0, monthly_books_world_js_1.supplierTypes)()]), LIST, LINES, {
    label: 'Paid, by supplier',
    'keep0.column': books_sources_js_1.BOOKS_COLUMNS.kind,
    'keep0.answers': 'Owed to suppliers',
    'by0.column': books_sources_js_1.BOOKS_COLUMNS.party,
    'figure0.column': books_sources_js_1.BOOKS_COLUMNS.debit,
    'figure0.label': 'Paid',
});
const BALANCE = (0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_world_js_1.baseAuthored)(), LIST, { reads: 'northstar.ledger:source.account_balances' }, {
    label: 'What the accounts hold',
    'by0.column': books_sources_js_1.BOOKS_COLUMNS.account,
    'figure0.column': books_sources_js_1.BOOKS_COLUMNS.net,
    'figure0.label': 'Holds',
    compare: 'before',
});
const FROM = (0, source_report_designs_js_1.sourceReportPatch)(
// The books of the design the reports run in, whose papers post.
(0, monthly_books_world_js_1.booksAuthored)([(0, monthly_books_world_js_1.supplierTypes)()]), LIST, LINES, {
    label: 'What it came from',
    rows: 'lines',
    'line0.label': 'From office payments',
    'line0.when0.column': books_sources_js_1.BOOKS_COLUMNS.from,
    'line0.when0.answers': 'Office payment',
    rest: 'Other',
    'figure0.column': books_sources_js_1.BOOKS_COLUMNS.debit,
    'figure0.label': 'Debit',
});
const SUPPLIER = (0, source_report_designs_js_1.sourceReportPatch)((0, monthly_books_world_js_1.booksAuthored)([(0, monthly_books_world_js_1.supplierTypes)()]), LIST, LINES, {
    label: 'Supplier A and others',
    rows: 'lines',
    'line0.label': 'Supplier A',
    'line0.when0.column': books_sources_js_1.BOOKS_COLUMNS.party,
    'line0.when0.answers': 'Supplier A (SUPPLIER-A)',
    rest: 'Other',
    'figure0.column': books_sources_js_1.BOOKS_COLUMNS.debit,
    'figure0.label': 'Debit',
});
const CASH = (0, source_report_designs_js_1.cashFlowReport)();
const EXPENSES = 120;
(0, node_test_1.default)('BOOKS-REPORT-1: reports on the books, made on the form', { timeout: 900_000 }, async (t) => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('source-books', [(0, monthly_books_world_js_1.supplierTypes)(), INCOME, PARTIES, BALANCE, FROM, CASH, SUPPLIER], async (w) => {
        const write = (day, lines, company = agent_world_js_1.COMPANY) => w.asOwner(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`, [
            w.releaseId,
            company,
            JSON.stringify({ civil: day }),
            JSON.stringify(lines.map(([code, side, amount]) => ({
                accountId: w.accounts.get(`${company} ${code}`),
                side,
                amount,
            }))),
            { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
        ]);
        const inside = (0, monthly_books_world_js_1.firstOf)(-1);
        const last = new Date(Date.parse((0, monthly_books_world_js_1.firstOf)(0)) - 86_400_000)
            .toISOString()
            .slice(0, 10);
        const read = async (report, days = { from: inside, through: last }, company = agent_world_js_1.COMPANY) => {
            const page = await w.visit((0, source_report_designs_js_1.booksReportUrl)(w.app.baseUrl, report, company, days));
            return {
                ...page,
                rows: [...page.html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
                    .map(([, row]) => [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, c]) => (0, visible_text_js_1.withoutTags)(c)))
                    .filter((cells) => cells.length),
            };
        };
        await write((0, monthly_books_world_js_1.firstOf)(-2), [
            ['1010', 'D', 100_00],
            ['4000', 'C', 100_00],
        ]);
        await t.test('more than 10,000 lines of a period are added up, not refused', async () => {
            // 100 entries of 121 lines: 12,100 lines, each cost of 1.00.
            const many = [
                ...Array.from({ length: EXPENSES }, () => ['6000', 'D', 1_00]),
                ['1010', 'C', EXPENSES * 1_00],
            ];
            for (let n = 0; n < 100; n += 1)
                await write(inside, many);
            await write(inside, [
                ['1010', 'D', 15_000_00],
                ['4000', 'C', 15_000_00],
            ]);
            const page = await read(INCOME);
            strict_1.default.equal(page.status, 200, page.text.slice(0, 600));
            strict_1.default.deepEqual(page.rows, [
                ['Sales', '15,000.00', '100.00'],
                ['Costs of running', '12,000.00', '0.00'],
                ['Result', '3,000.00', '100.00'],
            ], 'a year of lines is refused, or not added up');
        });
        await t.test('the statement made on the form is the ledger’s own', async () => {
            const [own] = await w.asOwner(`SELECT sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::text AS found
                 FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                 JOIN platform.ledger_accounts a USING (tenant_id,environment_id,account_id)
                 JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
                WHERE r.role_class IN ('income','expense') AND x.accounting_date BETWEEN $1 AND $2 AND l.company_id=$3`, [inside, last, agent_world_js_1.COMPANY]);
            strict_1.default.equal(own.found, '300000');
        });
        await t.test('what accounts hold stands at a day, beside the day before the period', async () => {
            const { rows } = await read(BALANCE);
            strict_1.default.deepEqual(rows, [
                ['1010 Bank', '3,100.00 CAD', '100.00 CAD'],
                ['4000 Sales', '-15,100.00 CAD', '-100.00 CAD'],
                ['6000 Rent', '12,000.00 CAD', ''],
                ['Total', '0.00 CAD', '0.00 CAD'],
            ]);
        });
        const supplier = await w.supplier('Supplier A');
        const paid = (0, node_crypto_1.randomUUID)();
        const own = (local) => `${monthly_books_world_js_1.NS}:field.custom_office_payment_${local}`;
        const made = await w.world.invoke('custom_office_payment_create', {
            recordId: paid,
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [own('name')]: 'Paid',
                [own('currency')]: 'CAD',
                [own('document_date')]: inside,
                [own('amount')]: '175',
            },
            relations: {
                [`${monthly_books_world_js_1.NS}:relation.custom_office_payment_supplier`]: supplier,
            },
        });
        strict_1.default.equal(made.outcome, 'succeeded');
        await w.issue('custom_office_payment', paid, w.accounts.get(`${agent_world_js_1.COMPANY} 1010`));
        await t.test('what is posted while a report is read does not part its start from its end', async () => {
            const reader = (0, engine_source_reads_js_1.engineSourceReader)('northstar.ledger');
            const { source } = reader;
            let posted = 0;
            // Between the lines and what the accounts hold, somebody posts.
            Object.assign(reader, {
                source: async (...asked) => {
                    if (asked[1].endsWith('account_balances') && !posted++)
                        await write(inside, [
                            ['1010', 'D', 33_00],
                            ['4000', 'C', 33_00],
                        ]);
                    return source(...asked);
                },
            });
            try {
                const page = await read(CASH);
                strict_1.default.equal(page.status, 200, page.text.slice(0, 400));
                strict_1.default.equal(posted, 2);
                strict_1.default.match(page.html, /data-report-ties="yes"/u);
                strict_1.default.doesNotMatch(page.html, /data-report-ties="no"/u, 'a posting in between was told as figures that do not agree');
            }
            finally {
                Object.assign(reader, { source });
            }
        });
        const without = async (permissionId) => {
            await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = transaction_timestamp()
              WHERE tenant_id = $1 AND permission_id = $2 AND revoked_at IS NULL`, [w.tenantId, permissionId]);
            await w.pool.query('UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1 WHERE tenant_id = $1', [w.tenantId]);
        };
        await t.test('a line on a supplier asks for the papers the name is read from', async () => {
            strict_1.default.equal((await read(SUPPLIER)).rows[0]?.[1], '175.00');
            const permission = `${monthly_books_world_js_1.NS}:permission.custom_office_payment_read`;
            await without(permission);
            const page = await read(SUPPLIER);
            // Given back first: what comes after reads the payments again.
            await w.pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                WHERE tenant_id = $1 AND permission_id = $2`, [w.tenantId, permission]);
            await w.pool.query('UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1 WHERE tenant_id = $1', [w.tenantId]);
            strict_1.default.deepEqual(page.rows, [], 'the payments of a supplier counted as 0.00');
            strict_1.default.match(page.text, /you may not read it/u);
        });
        await t.test('a name that may not be read is said, and its amount stays', async () => {
            strict_1.default.deepEqual((await read(PARTIES)).rows, [
                ['Supplier A (SUPPLIER-A)', '175.00 CAD'],
                ['Total', '175.00 CAD'],
            ]);
            await without(`${monthly_books_world_js_1.NS}:permission.party_read`);
            const kept = await read(PARTIES);
            strict_1.default.deepEqual(kept.rows, [
                ['Not shown to you', '175.00 CAD'],
                ['Total', '175.00 CAD'],
            ], 'a name was told, or its amount left out');
            strict_1.default.doesNotMatch(kept.html, /Supplier A/u);
        });
        await t.test('who may not read a kind of paper is told so, never 0.00', async () => {
            const [, first] = (await read(FROM)).rows.map((row) => row[1]);
            strict_1.default.equal((await read(FROM)).rows[0]?.[1], '175.00');
            strict_1.default.ok(first);
            await without(`${monthly_books_world_js_1.NS}:permission.custom_office_payment_read`);
            const page = await read(FROM);
            strict_1.default.deepEqual(page.rows, [], 'a kind of paper that may not be read counted as 0.00');
            strict_1.default.match(page.text, /you may not read it/u);
        });
        await t.test('the engine’s right alone, as it comes with closing the books, opens nothing', async () => {
            const other = (0, node_crypto_1.randomUUID)();
            strict_1.default.equal((await read(INCOME, undefined, other)).rows.length, 0, 'a company that is not there has figures');
            await without(`${monthly_books_world_js_1.NS}:permission.bookkeeping_report_read`);
            const [gate] = await w.asOwner(`SELECT EXISTS (SELECT FROM platform.current_policy_permission_grants
                 WHERE tenant_id=$1 AND permission_id='northstar.ledger:permission.journal_read' AND revoked_at IS NULL) AS held`, [w.tenantId]);
            strict_1.default.equal(gate.held, true);
            const page = await read(INCOME);
            strict_1.default.equal(page.rows.length, 0, 'every posted line was read');
            strict_1.default.doesNotMatch(page.text, /15,000/u);
            strict_1.default.match(page.text, /you may not read it/u);
        });
    });
});
