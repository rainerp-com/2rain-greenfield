"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-847 (estimate 130 s)
/**
 * CASH-BASIS-1 on PostgreSQL, by the real presses: a harbour bills its members and
 * pays its own bills; money is matched, taken back, written off. Its reports by
 * when it was paid are made on the form of Customize: the two ready ones, and one
 * of its own, on record types this test made, with its own lines and names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const books_sources_js_1 = require("../../packages/canonical-model/src/books-sources.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const books_gaps_world_js_1 = require("../helpers/books-gaps-world.js");
const ledger_file_world_js_1 = require("../helpers/ledger-file-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const write_off_designs_js_1 = require("../helpers/write-off-designs.js");
const LIST = `${monthly_books_world_js_1.NS}:surface.bookkeeping_draft_list`;
/** What a person needs who may see what things cost, and one paper of ours. */
const COST_READS = [
    `${part_for_record_designs_js_1.ARRIVAL}_read`,
    `${part_for_record_designs_js_1.ARRIVAL}_lines_read`,
    'custom_office_bill_read',
];
const field = (type, local) => `${monthly_books_world_js_1.NS}:field.${type}_${local}`;
(0, node_test_1.default)('income and costs when paid, by the real presses and the forms of Customize', { timeout: 900_000 }, async (t) => {
    const types = [...(0, part_for_record_designs_js_1.supplyChanges)((0, monthly_books_world_js_1.baseAuthored)()), (0, write_off_designs_js_1.mooringInvoice)()];
    types.push((0, write_off_designs_js_1.mooringPayment)(types));
    types.push((0, write_off_designs_js_1.neverPaid)(types), (0, monthly_books_world_js_1.supplierTypes)());
    const made = (0, monthly_books_world_js_1.booksAuthored)(types);
    const ready = (id, goods) => (0, source_report_designs_js_1.sourceReportPatch)(made, LIST, { ready: id }, { chosen0: goods });
    const PAID_REPORT = ready('when_paid', 'paid');
    const WHY = ready('why_when_paid', 'paid');
    const SOLD = (0, source_report_designs_js_1.sourceReportPatch)(made, LIST, { ready: 'when_paid' }, { chosen0: 'sold', label: 'When paid, goods when sold' });
    const OWN = (0, source_report_designs_js_1.sourceReportPatch)(made, LIST, { reads: books_sources_js_1.BOOKS_WHEN_PAID_SOURCE }, {
        label: 'What members gave the harbour',
        chosen0: 'sold',
        rows: 'lines',
        'line0.label': 'Berths',
        'line0.when0.column': books_sources_js_1.BOOKS_COLUMNS.from,
        'line0.when0.answers': 'Mooring invoice',
        'line1.label': 'Our own bills',
        'line1.when0.column': books_sources_js_1.BOOKS_COLUMNS.from,
        'line1.when0.answers': 'Office bill',
        rest: 'Anything else',
        'figure0.column': books_sources_js_1.BOOKS_COLUMNS.paidAmount,
        'figure0.label': 'Money',
        total: 'All money',
    });
    const NAMES = (0, source_report_designs_js_1.sourceReportPatch)(made, LIST, { reads: books_sources_js_1.BOOKS_WHEN_PAID_SOURCE }, {
        label: 'Paper by paper',
        chosen0: 'paid',
        'by0.column': books_sources_js_1.BOOKS_COLUMNS.what,
        'by1.column': books_sources_js_1.BOOKS_COLUMNS.paper,
        'by2.column': books_sources_js_1.BOOKS_COLUMNS.paidBy,
        'by3.column': books_sources_js_1.BOOKS_COLUMNS.party,
        'figure0.column': books_sources_js_1.BOOKS_COLUMNS.paidAmount,
        'figure0.label': 'Money',
        total: '',
    });
    await t.test('nobody chooses for the company how goods count', () => {
        for (const id of ['when_paid', 'why_when_paid'])
            strict_1.default.throws(() => (0, source_report_designs_js_1.sourceReportPatch)(made, LIST, { ready: id }), /Say first: “Goods count” when paid for or when sold or used\. Ask your accountant which one your business uses\./u);
    });
    await (0, monthly_books_world_js_1.withMonthlyBooks)('when-paid-real', [...types, PAID_REPORT, WHY, SOLD, OWN, NAMES], async (w) => {
        const g = (0, books_gaps_world_js_1.booksGaps)(w);
        const day = (0, monthly_books_world_js_1.today)();
        const member = await w.supplier('Member One');
        const chandler = await w.supplier('Chandler');
        const lost = (0, node_crypto_1.randomUUID)();
        await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [
            agent_world_js_1.COMPANY,
            lost,
            '6950',
            'northstar.ledger:role.other_expense',
            'Never paid by members',
        ]);
        /** A paper with one line, typed and issued. */
        const lined = async (type, party, amount, more = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await g.done(`${type}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field(type, 'name')]: 'Berth 7',
                    [field(type, 'currency')]: 'CAD',
                    [field(type, 'document_date')]: day,
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${type}_customer`]: party },
            });
            await g.done(`${type}_lines_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field(type, 'lines_line_number')]: '1',
                    [field(type, 'lines_item')]: 'Berth',
                    [field(type, 'lines_amount')]: amount,
                    ...more,
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${type}_lines_parent`]: recordId },
            });
            await w.issue(type, recordId);
            return recordId;
        };
        const money = async (type, link, party, amount) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            await g.done(`${type}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [field(type, 'name')]: `Money ${amount}`,
                    [field(type, 'currency')]: 'CAD',
                    [field(type, 'document_date')]: day,
                    [field(type, 'amount')]: amount,
                },
                relations: { [`${monthly_books_world_js_1.NS}:relation.${type}_${link}`]: party },
            });
            await w.issue(type, recordId, w.accounts.get(`${agent_world_js_1.COMPANY} 1010`));
            return recordId;
        };
        const use = async (application, recordId, target, amount, expectedRevision = 2) => {
            const applicationId = (0, node_crypto_1.randomUUID)();
            await g.done(`${application}_create`, {
                recordId,
                expectedRevision,
                arguments: { lines: [{ applicationId, target, amount }] },
            });
            return applicationId;
        };
        const read = async (report, company = agent_world_js_1.COMPANY, status = 200) => {
            const page = await w.visit((0, source_report_designs_js_1.booksReportUrl)(w.app.baseUrl, report, company, {
                from: `${day.slice(0, 7)}-01`,
                through: day,
            }));
            strict_1.default.equal(page.status, status, page.text.slice(0, 600));
            return { ...page, rows: (0, source_report_designs_js_1.reportRows)(page.html) };
        };
        const berth = await lined(write_off_designs_js_1.MOORING, member, '100');
        const first = await money(write_off_designs_js_1.PAID, 'customer', member, '40');
        const matched = await use('custom_payment_use', first, berth, '40');
        const bill = await w.bill(chandler, 'Rope', '30');
        const paid = await money('custom_office_payment', 'supplier', chandler, '30');
        await use('custom_office_allocation', paid, bill, '30');
        await money(write_off_designs_js_1.PAID, 'customer', member, '7');
        await t.test('what was paid, and why it differs from the books', async () => {
            strict_1.default.deepEqual((await read(PAID_REPORT)).rows, [
                ['Income', '40.00'],
                ['Costs', '-30.00'],
                ['Profit when paid', '10.00'],
                [
                    'Not matched to a paper yet. Match these payments first; money that came in counts when it is matched.',
                    '7.00',
                ],
            ]);
            strict_1.default.deepEqual((await read(WHY)).rows, [
                ['Profit in the books', '70.00'],
                ['Not paid yet, or written off', '-60.00'],
                ['Profit when paid', '10.00'],
            ]);
        });
        await t.test('a report of the company’s own, on types nobody here knows', async () => {
            const page = await read(OWN);
            strict_1.default.deepEqual(page.rows, [
                ['Berths', '40.00'],
                ['Our own bills', '-30.00'],
                ['Anything else', '7.00'],
                ['All money', '17.00'],
            ]);
            strict_1.default.match(page.text, /Goods count when sold or used\./u);
            const { rows } = await read(NAMES);
            const [income] = rows.filter(([what]) => what === 'Income');
            strict_1.default.match(income.join(' | '), /^Income \| Berth 7 .*\| Money 40 .*\| Member One \(MEMBER-ONE\) \| 40\.00 CAD$/u);
        });
        await t.test('an undone payment leaves the invoice and waits again', async () => {
            await g.done('custom_payment_use_archive', {
                recordId: first,
                expectedRevision: 3,
                arguments: { applicationIds: [matched] },
            });
            strict_1.default.deepEqual((await read(PAID_REPORT)).rows.slice(0, 4), [
                ['Income', '0.00'],
                ['Costs', '-30.00'],
                ['Profit when paid', '-30.00'],
                [
                    'Not matched to a paper yet. Match these payments first; money that came in counts when it is matched.',
                    '47.00',
                ],
            ]);
            strict_1.default.deepEqual((await read(WHY)).rows, [
                ['Profit in the books', '70.00'],
                ['Not paid yet, or written off', '-100.00'],
                ['Profit when paid', '-30.00'],
            ]);
            await use('custom_payment_use', first, berth, '40', 4);
        });
        await t.test('what is never paid: 40.00 of profit, not 100.00', async () => {
            const off = await lined(write_off_designs_js_1.LOST, member, '60', {
                [field(write_off_designs_js_1.LOST, 'lines_account_number')]: '6950',
            });
            await use('custom_never_paid_use', off, berth, '60');
            const { rows } = await read(PAID_REPORT);
            strict_1.default.deepEqual(rows.slice(0, 3), [
                ['Income', '40.00'],
                ['Costs', '-30.00'],
                ['Profit when paid', '10.00'],
            ]);
            strict_1.default.deepEqual((await read(WHY)).rows, [
                ['Profit in the books', '10.00'],
                ['Not paid yet, or written off', '0.00'],
                ['Profit when paid', '10.00'],
            ]);
        });
        await t.test('another company’s money is not here', async () => {
            const f = await (0, ledger_file_world_js_1.ledgerFileWorld)(w);
            const quay = await f.company('QUAY', 'New Quay');
            const page = await read(PAID_REPORT, quay);
            strict_1.default.deepEqual(page.rows, [], 'another company’s money is told here');
            strict_1.default.match(page.text, /There is nothing to list for this/u);
            await w.asOwner(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`, [
                w.releaseId,
                quay,
                JSON.stringify({ civil: day }),
                JSON.stringify([
                    {
                        accountId: w.accounts.get(`${quay} 1010`),
                        side: 'D',
                        amount: 500,
                    },
                    {
                        accountId: w.accounts.get(`${quay} 4000`),
                        side: 'C',
                        amount: 500,
                    },
                ]),
                { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
            ]);
            strict_1.default.deepEqual((await read(PAID_REPORT, quay)).rows, [
                ['Income', '5.00'],
                ['Profit when paid', '5.00'],
            ]);
            strict_1.default.deepEqual((await read(PAID_REPORT)).rows[0], [
                'Income',
                '40.00',
            ]);
        });
        await t.test('who may not see what things cost: the same here as in the income statement', async () => {
            const cost = (0, node_crypto_1.randomUUID)();
            const stock = (0, node_crypto_1.randomUUID)();
            for (const [id, code, kind] of [
                [cost, '5900', 'cost_of_sales'],
                [stock, '1290', 'inventory_asset'],
            ])
                await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [agent_world_js_1.COMPANY, id, code, `northstar.ledger:role.${kind}`, 'Ropes']);
            await w.asOwner(`SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`, [
                w.releaseId,
                agent_world_js_1.COMPANY,
                JSON.stringify({ civil: day }),
                JSON.stringify([
                    { accountId: cost, side: 'D', amount: 2_345 },
                    { accountId: stock, side: 'C', amount: 2_345 },
                ]),
                { operationReceiptId: (0, node_crypto_1.randomUUID)(), entryOrdinal: 1 },
            ]);
            const statement = () => w.visit(`${w.app.baseUrl}/?${new URLSearchParams({
                surface: `${monthly_books_world_js_1.NS}:surface.legal_entity_detail`,
                record: agent_world_js_1.COMPANY,
                inquiry: `${monthly_books_world_js_1.NS}:query.bookkeeping_income_statement`,
                'inquiry.from': `${day.slice(0, 7)}-01`,
                'inquiry.asOf': day,
            }).toString()}`);
            /** The cost of what was sold, on both, and who was paid. */
            const seen = async () => ({
                statement: (await statement()).text.includes('23.45'),
                report: (await read(SOLD)).rows.some(([line, amount]) => line === 'Cost of goods' && amount === '-23.45'),
                names: (await read(NAMES)).text.includes('Chandler'),
            });
            strict_1.default.deepEqual(await seen(), {
                statement: true,
                report: true,
                names: true,
            });
            // No right to what items cost: neither bills nor receipts.
            const costs = COST_READS.map((one) => `${monthly_books_world_js_1.NS}:permission.${one}`);
            await g.holds('manager', null, costs);
            // The right to the statements is the right to their sums; whom a
            // cost was paid to goes by the right to that paper, as in the list.
            strict_1.default.deepEqual(await seen(), {
                statement: true,
                report: true,
                names: false,
            });
            // Without the statements neither of the two tells anything.
            await g.holds('manager', null, [
                ...costs,
                `${monthly_books_world_js_1.NS}:permission.bookkeeping_report_read`,
            ]);
            strict_1.default.doesNotMatch((await statement()).text, /23\.45/u);
            for (const report of [SOLD, PAID_REPORT, WHY])
                strict_1.default.doesNotMatch((await read(report, agent_world_js_1.COMPANY, 403)).text, /\d\.\d\d/u);
            await g.holds('manager', null);
        });
        await t.test('a payment nobody can follow: nothing is told, and it is said', async () => {
            const client = await w.pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SET LOCAL session_replication_role = replica');
                await client.query(`UPDATE platform.trust_domain_events SET payload=payload-'applications' WHERE payload#>'{applications,value}' ? $1`, [matched]);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
            for (const report of [PAID_REPORT, WHY]) {
                const page = await read(report, agent_world_js_1.COMPANY, 422);
                strict_1.default.deepEqual(page.rows, []);
                strict_1.default.match(page.text, /cannot be followed to the paper it settled/u);
            }
        });
        await t.test('without the right to the statements there is no figure', async () => {
            await g.holds('manager', null, [
                'northstar.ledger:permission.journal_read',
            ]);
            const page = await w.visit((0, source_report_designs_js_1.booksReportUrl)(w.app.baseUrl, PAID_REPORT, agent_world_js_1.COMPANY));
            strict_1.default.doesNotMatch(page.text, /\d\.\d\d/u);
        });
    });
});
