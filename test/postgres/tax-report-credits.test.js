"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-585 (estimate 120 s)
/**
 * SALES-TAX-T8 on an invoice type in use: a bill from before tax was turned on
 * stands on a line of its own, and so does its credit; a credit that names its
 * invoice gives back on the account the invoice used, also after the account
 * changed. Rates are invented: tax A 10 %, tax B 4 %.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'end',
    rule: 'Time rates',
    units: ['day'],
    prices: ['100'],
};
const QUARTER = { from: '2026-01-01', through: '2026-03-31' };
(0, node_test_1.default)('SALES-TAX-T8: bills from before tax, and credits that name their invoice', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('tax-report-credits', [HIRES], false, async (hires) => {
        const { app, pool, world, change, customer } = hires;
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const tax = await (0, sales_tax_world_js_1.salesTax)(hires, books);
        const party = await customer('Harbour Works');
        const read = async (request = QUARTER) => {
            const answer = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.taxReport.read(view, {
                company: agent_world_js_1.COMPANY,
                ...request,
            }));
            strict_1.default.ok(answer.kind === 'report', JSON.stringify(answer));
            return answer;
        };
        const sales = async (request) => (await read(request)).sales.map((r) => [
            r.currency,
            r.all,
            r.sold,
            r.bare,
            r.bareCount,
        ]);
        const issued = async (day, lines) => {
            const bill = await tax.byHand(party, day, lines);
            await tax.issue(sales_tax_world_js_1.INVOICE, bill.invoice, bill.lines);
            return bill;
        };
        const three = ['33.33', '33.33', '33.33'].map((amount) => ({
            amount,
            code: 'BOTH',
        }));
        const before = await issued('2025-12-20', [{ amount: '70' }]);
        const old = await issued('2026-01-15', [{ amount: '500' }]);
        await change(sales_tax_world_js_1.TAX_ON);
        const taxed = await issued('2026-02-10', three);
        await t.test('500.00 from before tax and 99.99 after it: 599.99 in all, 500.00 of it without tax settings', async () => {
            strict_1.default.deepEqual(await sales(), [['CAD', '599.99', '99.99', '500.00', 1]], 'sales without tax settings are missing');
            const report = await read();
            strict_1.default.deepEqual(report.taxes.map((r) => [r.label, r.taxed, r.untaxed]), [
                ['Tax A', '99.99', '0.00'],
                ['Tax B', '99.99', '0.00'],
            ], 'a sale nobody answered for was put under "without this tax"');
            strict_1.default.equal(report.ties, true);
            strict_1.default.deepEqual(await sales({ from: '2026-01-01', through: '2026-01-31' }), [['CAD', '500.00', '0.00', '500.00', 1]]);
            const { behind } = await read({
                ...QUARTER,
                behind: {
                    figure: 'bare',
                    currency: 'CAD',
                    tax: null,
                    account: null,
                },
            });
            strict_1.default.deepEqual(behind.rows.map((r) => [r.document?.record, r.amount]), [[old.invoice, '500.00']]);
        });
        await t.test('a credit and a void of such a bill are a minus on the same line', async () => {
            const credit = await tax.creditOf(old, '2026-02-20', [
                [old.lines[0], '100'],
            ]);
            await (await tax.press(sales_tax_world_js_1.CREDIT, credit)).confirm();
            strict_1.default.deepEqual(await sales(), [
                ['CAD', '499.99', '99.99', '400.00', 2],
            ]);
            await tax.voided(sales_tax_world_js_1.INVOICE, before.invoice);
            strict_1.default.deepEqual(await sales({ from: '2026-04-01' }), [
                ['CAD', '-70.00', '0.00', '-70.00', 1],
            ]);
        });
        await t.test('a credit after the account changed gives back on the account of its invoice, and its void too', async () => {
            await tax.account('2120', sales_tax_world_js_1.TAX_A);
            await issued('2026-02-20', [{ amount: '50', code: 'BOTH' }]);
            const credit = await tax.creditOf(taxed, '2026-03-01', [
                [taxed.lines[0], '33.33'],
            ]);
            await (await tax.press(sales_tax_world_js_1.CREDIT, credit)).confirm();
            const accounts = async (request) => {
                const report = await read(request);
                strict_1.default.equal(report.ties, true);
                return report.accounts.map((r) => [r.code, r.bills, r.movement]);
            };
            strict_1.default.deepEqual(await accounts(), [
                ['2100', '6.67', '6.67'],
                ['2110', '4.67', '4.67'],
                ['2120', '5.00', '5.00'],
            ]);
            await tax.voidCredit(credit);
            strict_1.default.deepEqual(await accounts({ from: '2026-01-01' }), [
                ['2100', '10.00', '10.00'],
                ['2110', '6.00', '6.00'],
                ['2120', '5.00', '5.00'],
            ]);
        });
    }, { onTestClock: true, credits: true });
});
