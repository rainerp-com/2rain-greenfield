"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-574 (estimate 240 s)
/**
 * SALES-TAX-T3A, closing round: what a corrected return says is too much, on an
 * invoice with sales tax. Rates are invented: tax A 10 %, tax B 4 %. 7 days at
 * 30.00 are 210.00, 239.40 with tax; back after 5 days it is 60.00 too much.
 * Goodwill of 57.00 is used on the invoice: it holds tax and 60.00 does not, so
 * no difference of the two is named.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'end',
    rule: 'Day rate',
    units: ['day'],
    prices: ['30'],
    corrections: true,
};
(0, node_test_1.default)('a corrected return on a taxed invoice: an amount before tax and a credit with tax are never taken off each other', { timeout: 900_000 }, async () => {
    await (0, rate_hires_js_1.withHires)('sales-tax-corrected', [HIRES], false, async (hires) => {
        const { app, pool, world, hire, customer } = hires;
        const first = await hire(HIRES, credit_ahead_world_js_1.AGREED, 2);
        const form = (0, rate_hires_js_1.controls)(await first.get(true), 'name="priceAmount0"', `name="pricePlan" value="${HIRES.rule}"`);
        const priced = await first.post({
            ...form,
            priceAmount0: '30',
            priceFrom: '2026-01-01',
        });
        await first.post((0, rate_hires_js_1.controls)(priced.html, 'confirmationGrant'));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const tax = await (0, sales_tax_world_js_1.salesTax)(hires, books);
        const party = await customer('Back early');
        const on = await hire(HIRES, credit_ahead_world_js_1.AGREED, 90, party);
        await on.out(7 * rate_hires_js_1.DAY);
        await on.elapsed(8 * rate_hires_js_1.DAY);
        await on.generate();
        const [line] = await on.lines();
        strict_1.default.deepEqual(await (0, sales_tax_world_js_1.issueTaxed)(tax, books.date, [line], '2026-05-12'), ['210.00', '29.40', '239.40', '239.40']);
        await (0, credit_ahead_world_js_1.usedOn)(books).use('custom_goodwill', party, line.invoice, '57');
        const earlier = await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-09T10:00');
        strict_1.default.match(earlier.shown, /CAD 60\.00 too much: CAD 60\.00 before sales tax is to be credited on HI-\S+\. GW-\d+ CAD 57\.00, sales tax included, was used there already and names no line\./u, 'a credit with tax is taken off an amount without it');
        strict_1.default.doesNotMatch(earlier.shown, /CAD 3\.00/u);
        await (0, hire_corrections_js_1.done)(earlier.press());
        (0, hire_corrections_js_1.says)((0, rate_hires_js_1.words)(await on.get()) + (await on.prepare()).shown, 'CAD 60.00 before sales tax is to be credited on ');
    }, { onTestClock: true, credits: true, payments: true, more: sales_tax_world_js_1.TAX_ON });
});
