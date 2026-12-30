"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-574 (estimate 240 s)
/**
 * SALES-TAX-T3A, closing round: the button that credits time billed ahead and
 * not used, on an invoice with sales tax. Rates are invented: tax A 10 %, tax
 * B 4 %. 28 days billed ahead for 1,000.00 and a waiver of 120.00 are 1,276.80
 * with tax. Back after 10 days: 300.00 and 36.00 are drafted, 383.04 with tax.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
(0, node_test_1.default)('time billed ahead with tax and not used: the draft gives its tax back at Issue', { timeout: 900_000 }, async () => {
    await (0, credit_ahead_world_js_1.withAheadHires)('sales-tax-ahead', credit_ahead_world_js_1.AHEAD, async ({ hires, books, review, drafted }) => {
        const { hire, customer } = hires;
        const tax = await (0, sales_tax_world_js_1.salesTax)(hires, books);
        const party = await customer('Harbour Works');
        const on = await hire(credit_ahead_world_js_1.AHEAD, credit_ahead_world_js_1.AGREED, 90, party);
        const returned = await on.out(null);
        await on.elapsed(2 * rate_hires_js_1.HOUR);
        await on.generate();
        const billed = await (0, sales_tax_world_js_1.issueTaxed)(tax, books.date, await on.lines(), '2026-06-01');
        strict_1.default.deepEqual(billed, ['1120.00', '156.80', '1276.80', '1276.80']);
        await on.elapsed(28 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
        await returned(29 * rate_hires_js_1.DAY);
        await on.correct({ end: (10 - 29) * rate_hires_js_1.DAY });
        await on.elapsed(40 * rate_hires_js_1.DAY);
        await (await review(on)).confirm();
        const lines = await drafted(on);
        strict_1.default.deepEqual(lines.map(({ cents }) => cents).sort((a, b) => b - a), [30_000, 3_600]);
        const { credit } = lines[0];
        const { said } = await tax.press(sales_tax_world_js_1.CREDIT, credit);
        strict_1.default.match(said, /Total CAD 383\.04/u);
        // By its own operation: the page's one press for "issue and use" fails
        // on such a credit without tax too (see the record).
        await tax.issue(sales_tax_world_js_1.CREDIT, credit, lines.map(({ line }) => line));
        strict_1.default.deepEqual((await tax.figure(sales_tax_world_js_1.CREDIT, credit)).slice(0, 3), [
            '336.00',
            '47.04',
            '383.04',
        ]);
    }, { more: sales_tax_world_js_1.TAX_ON });
});
