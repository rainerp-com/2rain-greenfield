"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-272 (estimate 100 s)
/**
 * BATCH-272, the second join: a normal month (BOOKS-MONTH-1) with tax
 * (SALES-TAX-T7A, T8). Invented: tax A 10 % and claimed back, tax B 4 % and not.
 * By hand: bills of 100.00 with tax A, 110.00, and of 50.00 with both, 57.00,
 * are paid with one yes, 167.00; the report says 15.00 to claim back before and
 * after. A journal with a tax line repeats without its tax, and says so.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const ledger_refusals_js_1 = require("../../apps/web/src/ledger-refusals.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const LINE = 'bookkeeping_draft_line';
(0, node_test_1.default)('BATCH-272: a month with tax: bills paid together, a journal that repeats', { timeout: 900_000 }, async (t) => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('batch-272-monthly', [
        (0, monthly_books_world_js_1.supplierTypes)(),
        { kind: 'declareDocumentTax', schemaVersion: 'v6', entity: monthly_books_world_js_1.BILL_TYPE },
        { kind: 'declareJournalTax', entity: monthly_books_world_js_1.DRAFT },
        (0, monthly_books_world_js_1.ticksToPay)(),
        (0, monthly_books_world_js_1.repeats)(),
    ], async (w) => {
        const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(w.pool, [
            w.tenantId,
            w.environmentId,
            agent_world_js_1.COMPANY,
        ]);
        await taxes.account('1300', [supplier_tax_world_js_1.TAX_A]);
        await taxes.account('1310', [supplier_tax_world_js_1.TAX_B]);
        const report = () => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
            const answer = await w.app.runtime.taxReport.read(view, {
                company: agent_world_js_1.COMPANY,
                from: (0, monthly_books_world_js_1.firstOf)(-3),
                through: (0, monthly_books_world_js_1.today)(),
            });
            strict_1.default.ok(answer.kind === 'report', JSON.stringify(answer));
            strict_1.default.equal(answer.ties, true, JSON.stringify(answer.broken));
            return answer.taxes.map((r) => [
                r.label,
                r.claimed,
                r.claimedByHand,
            ]);
        });
        await t.test('two taxed bills, one yes: 167.00 leaves the bank, and the report stays', async () => {
            const supplier = await w.supplier('Supplier A');
            const day = (0, monthly_books_world_js_1.firstOf)(-1);
            const bills = [
                await w.bill(supplier, 'Paper', '100', day, agent_world_js_1.COMPANY, 'ONLY-A'),
                await w.bill(supplier, 'Tools', '50', day, agent_world_js_1.COMPANY, 'BOTH'),
            ];
            const owed = {
                1300: '1500',
                2000: '-16700',
                6000: '15200',
            };
            strict_1.default.deepEqual(await w.books(), owed);
            const before = await report();
            strict_1.default.deepEqual(before[0], ['Tax A', '15.00', '0.00']);
            const page = w.listUrl('custom_office_bill');
            const open = await w.visit(page);
            const read = await w.visit(page, {
                ...Object.fromEntries(bills.map((id) => [
                    `tick_${id}`,
                    new RegExp(`name="tick_${id}" type="checkbox" value="([^"]+)"`, 'u').exec(open.html)[1],
                ])),
                tickButton: 'Pay the ticked bills',
                ask_date: (0, monthly_books_world_js_1.today)(),
                ask_account: w.accounts.get(`${agent_world_js_1.COMPANY} 1010`),
                tickStep: 'review',
            });
            strict_1.default.match(read.text, /rows?, CAD 167\.00/u);
            const paid = await w.visit(page, {
                ...read.fields,
                tickStep: 'press',
            });
            strict_1.default.match(paid.text, /Done: \d rows?, CAD 167\.00/u);
            strict_1.default.deepEqual((await w.documents(monthly_books_world_js_1.PAYMENT_TYPE)).map((p) => [p.total, p.state]), [['167', 'settled']]);
            const { 2000: payable, ...rest } = await w.books();
            strict_1.default.equal(payable, '0');
            strict_1.default.deepEqual(rest, {
                1010: '-16700',
                1300: '1500',
                6000: '15200',
            });
            strict_1.default.deepEqual(await report(), before, 'a payment moved tax');
        });
        await t.test('the month’s draft holds no tax: it is not posted before a person says which', async () => {
            const lines = w.table(`northstar.app:entity.${LINE}`);
            const field = (name) => `${monthly_books_world_js_1.NS}:field.${name}`;
            const change = async (id, expectedRevision, patch) => {
                const done = await w.world.invoke(`${LINE}_update`, {
                    recordId: id,
                    expectedRevision,
                    patch,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            const taxLine = async (draft) => (await w.pool.query(`SELECT record_id AS id, revision::text FROM ${lines.name}
                    WHERE ${lines.column(`${monthly_books_world_js_1.NS}:relation.${LINE}_draft`)}=$1 AND ${lines.column(field(`${LINE}_account_code`))}='1300'`, [draft])).rows[0];
            const named = {
                [field(`custom_${LINE}_tax`)]: 'Tax A',
                [field(`custom_${LINE}_tax_use`)]: `${monthly_books_world_js_1.NS}:option.custom_${LINE}_tax_use_claimed_back`,
            };
            const first = await w.journal((0, monthly_books_world_js_1.firstOf)(-1), 'Licence', [
                ['6000', 'D', '20'],
                ['1300', 'D', '2'],
                ['1010', 'C', '22'],
            ]);
            const typed = await taxLine(first);
            await change(typed.id, Number(typed.revision), named);
            const setUp = w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                journal: first,
            });
            const form = await w.visit(setUp);
            strict_1.default.match(form.text, /Not copied, so fill it in on each draft: Tax, Tax is\./u, 'the page does not say in words that the tax is not copied');
            const done = await w.visit(setUp, {
                ...form.fields,
                repeatUntil: (0, monthly_books_world_js_1.firstOf)(1).slice(0, 7),
                booksStep: 'setUp',
            });
            strict_1.default.equal(done.status, 200, done.text.slice(0, 600));
            const page = w.listUrl('bookkeeping_draft', { books: 'repeat' });
            const due = await w.visit(page);
            await w.visit(page, { ...due.fields, booksStep: 'make' });
            const made = (await w.drafts('Licence')).find(({ day }) => day === (0, monthly_books_world_js_1.firstOf)(0));
            strict_1.default.deepEqual(made?.lines, [
                '6000 D 20',
                '1300 D 2',
                '1010 C 22',
            ]);
            const press = async (name) => {
                const done = await w.world.invoke(`bookkeeping_draft_${name}`, {
                    recordId: made.id,
                    expectedRevision: (await w.world.read('bookkeeping_draft', made.id)).revision,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await press('ready');
            const books = await w.books();
            strict_1.default.match(await press('post').then(() => 'posted', (error) => String((0, ledger_refusals_js_1.ledgerRefusalSentence)(error))), /is the account of a sales tax.*fill in Tax and Tax is/u);
            strict_1.default.deepEqual(await w.books(), books);
            strict_1.default.deepEqual((await report())[0], ['Tax A', '15.00', '0.00']);
        });
    });
});
