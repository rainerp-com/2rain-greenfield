"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-514 (estimate 260 s)
/**
 * SALES-TAX-T3A: the ready form "Sales tax on ...", from the Customize page to
 * a printed invoice. The invoice and the credit of its lines go live in one
 * change; a charge that was given a code drafts its lines with it, one that was
 * not leaves them blank; a credit note that names no line is on only when it
 * is ticked. Rates are invented: tax A 10 %, tax B 4 %.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'month',
    rule: 'Time rates',
    units: ['month'],
    prices: ['250'],
};
const FEBRUARY = Date.parse('2026-02-01') - Date.parse('2026-01-01') + 10 * rate_hires_js_1.HOUR;
(0, node_test_1.default)('SALES-TAX-T3A: an owner turns tax on by the ready form and issues a taxed bill', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('sales-tax-form', [HIRES], false, async (hires) => {
        const { app, pool, world, hire, review, releasing, customer } = hires;
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const party = await customer('Harbour Works');
        const priced = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', 2);
        const shown = await review(priced, ['250']);
        await priced.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const tax = await (0, sales_tax_world_js_1.salesTax)(hires, books);
        const url = new URL('/?customize=', app.baseUrl);
        const headers = {
            cookie: 'northstar-demo-actor=manager',
            origin: url.origin,
        };
        const customize = async (form) => (await fetch(url, {
            headers,
            ...(form && {
                method: 'POST',
                body: new URLSearchParams(form),
            }),
        })).text();
        const opened = async () => (0, rate_hires_js_1.controls)(await customize(), 'taxInvoice');
        // The test's clock is no table of a release, so Customize opens without it.
        await releasing(async () => {
            await t.test('a code typed wrong is refused in words', async () => {
                const form = await opened();
                const said = (0, rate_hires_js_1.words)(await customize({ ...form, taxCode0: 'both' }));
                strict_1.default.match(said, /“both” is not a tax code: use capital letters/u);
            });
            let preview = '';
            await t.test('the form names the invoice, its credit and what drafts its lines, and says what will happen', async () => {
                const page = await customize();
                strict_1.default.match((0, rate_hires_js_1.words)(page), /Sales tax on Hire invoice/u);
                const form = (0, rate_hires_js_1.controls)(page, 'taxInvoice');
                const unit = Object.keys(form).find((name) => name.startsWith('taxMaker') &&
                    form[name].includes('Unit rates'));
                strict_1.default.ok(unit, JSON.stringify(form));
                // A box nobody ticked is not sent by a browser.
                const goodwill = Object.keys(form).filter((name) => name.startsWith('taxCredit:'));
                strict_1.default.equal(goodwill.length, 1);
                const answers = Object.fromEntries(Object.entries(form).filter(([name]) => !goodwill.includes(name)));
                preview = await customize({
                    ...answers,
                    [unit.replace('taxMaker', 'taxCode')]: 'BOTH',
                });
                const said = (0, rate_hires_js_1.words)(preview);
                for (const sentence of [
                    /What is issued or voided already stays exactly as it is/u,
                    /“Hire credit” takes back lines of this invoice, so it is turned on in the same change/u,
                    /“Goodwill” stays without sales tax: it gives back no tax/u,
                    /of Unit rates drafts its lines with tax code BOTH/u,
                    /of Time rates names no tax code: its lines wait for a person/u,
                    // What whoever approves reads.
                    /Adds tax to “Hire invoice”: each line names its tax code/u,
                    /Adds tax to “Hire credit”: a credit gives back the tax the invoice it names was issued with/u,
                ])
                    strict_1.default.match(said, sentence);
            });
            let page = preview;
            for (const action of ['approve', 'activate']) {
                const form = (0, rate_hires_js_1.controls)(page, `name="action" value="${action}"`);
                page = await customize(form);
            }
            strict_1.default.match((0, rate_hires_js_1.words)(page), /live/iu);
        });
        await t.test('a charge with a code drafts, issues and prints with both taxes', async () => {
            const on = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', 180, party);
            await on.elapsed(FEBRUARY);
            await on.generate();
            const [line] = await on.lines();
            const { invoice } = line;
            strict_1.default.equal((await tax.stored(sales_tax_world_js_1.INVOICE + '_lines', line.line))[`northstar.app:field.${sales_tax_world_js_1.INVOICE}_lines_tax_code`], 'BOTH');
            await books.date(invoice, '2026-02-01');
            // The code is the button's: another one typed over it is no answer
            // to a blank, and what stands is drafted again.
            await books.invoke(`${sales_tax_world_js_1.INVOICE}_lines_update`, {
                recordId: line.line,
                expectedRevision: await books.revision(`${sales_tax_world_js_1.INVOICE}_lines`, line.line),
                patch: {
                    [`northstar.app:field.${sales_tax_world_js_1.INVOICE}_lines_tax_code`]: 'NONE',
                },
            });
            const changed = await tax.press(sales_tax_world_js_1.INVOICE, invoice);
            const refused = await changed.confirm();
            strict_1.default.equal((await tax.figure(sales_tax_world_js_1.INVOICE, invoice))[2], null, 'a tax code the charge named was changed without a word');
            strict_1.default.match((0, rate_hires_js_1.words)(refused.html), /Tax code/u);
            await on.generate();
            const { said, confirm } = await tax.press(sales_tax_world_js_1.INVOICE, invoice);
            strict_1.default.match(said, /Total CAD 570\.00/u);
            await confirm();
            strict_1.default.deepEqual(await tax.entries(invoice), [
                [
                    'openItem.issue',
                    '1100 D 57000',
                    '2100 C 5000',
                    '2110 C 2000',
                    '4000 C 50000',
                ],
            ]);
            strict_1.default.match(await tax.printed(sales_tax_world_js_1.INVOICE, invoice), /Tax A\n10 %\n500\.00\n50\.00/u);
        });
        await t.test('once tax is on, only the charge without a code is still asked for', () => releasing(async () => {
            const said = (0, rate_hires_js_1.words)(await customize());
            strict_1.default.doesNotMatch(said, /Sales tax on Hire invoice/u);
            strict_1.default.match(said, /Tax codes on Hire invoice/u);
            const form = (0, rate_hires_js_1.controls)(await customize(), 'taxInvoice');
            strict_1.default.deepEqual(Object.keys(form).filter((name) => name.startsWith('taxMaker')), ['taxMaker0']);
            strict_1.default.match(form.taxMaker0, /Time rates/u);
        }));
    }, {
        onTestClock: true,
        credits: true,
        payments: true,
        unitRates: { unit: 'month', also: [], schedule: 'month' },
        more: [(0, sales_tax_world_js_1.paper)(sales_tax_world_js_1.INVOICE, 'Hire invoice')],
    });
});
