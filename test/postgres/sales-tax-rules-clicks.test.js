"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-575 (estimate 240 s)
/**
 * SALES-TAX-T4A clicked in a real browser: a rule entered on the page "Sales
 * tax", one that puts a planned rule out of use, two people at once; the rules
 * turned on for an invoice in Customize; and an invoice whose page says which
 * rule gave each line its code, before and after it is issued. Every rate,
 * place and rule is invented: tax A 10 %, tax B 4 %.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const sales_tax_world_js_1 = require("../helpers/sales-tax-world.js");
const tax_rules_world_js_1 = require("../helpers/tax-rules-world.js");
const AGREED = '2026-05-04T10:00';
(0, node_test_1.default)('SALES-TAX-T4A clicks', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('sales-tax-rules-clicks', [tax_rules_world_js_1.RULED_HIRES], false, async (hires) => {
        const { app, pool, world, hire, review, releasing, customer } = hires;
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const party = await customer('Harbour Works');
        const priced = await hire(tax_rules_world_js_1.RULED_HIRES, AGREED, 2);
        const shown = await review(priced, tax_rules_world_js_1.RULED_HIRES.prices);
        await priced.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const tax = await (0, sales_tax_world_js_1.salesTax)(hires, books);
        const rules = (0, tax_rules_world_js_1.taxRules)(hires);
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        });
        try {
            const person = async (actor) => {
                const context = await browser.newContext();
                await context.addCookies([
                    { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(20_000);
                return page;
            };
            const page = await person('manager');
            const said = async (on = page) => (await on.locator('main').innerText()).replace(/\s+/gu, ' ');
            const open = async (on = page) => {
                await on.goto(app.baseUrl);
                await on.locator('.shell-account > summary').click();
                await on
                    .getByRole('link', { name: 'Sales tax', exact: true })
                    .click();
                await on.getByRole('heading', { name: /^Tax rules of /u }).waitFor();
            };
            const fill = async ([kind, place, code, from], on = page) => {
                await on.getByLabel(/^Kind of line/u).fill(kind);
                await on.locator('select[name=place]').selectOption({
                    label: place,
                });
                await on.locator('select[name=answer]').selectOption(code);
                await on.getByLabel('First day this rule counts').fill(from);
                await on.getByRole('button', { name: 'Look at it' }).click();
                await on.waitForLoadState('load');
                return said(on);
            };
            const add = async (rule, on = page) => {
                await open(on);
                await on.getByRole('link', { name: 'Add a tax rule' }).click();
                return fill(rule, on);
            };
            const yes = async (on = page) => {
                await on.getByRole('button', { name: /^Yes, /u }).click();
                await on.waitForLoadState('load');
                return said(on);
            };
            const listed = (on = page) => on.locator('[data-tax-rules]').innerText();
            await t.test('the table starts empty; a rule is looked at, confirmed and listed', async () => {
                await open();
                strict_1.default.match(await listed(), /No tax rule yet\./u);
                const looked = await add(['Rent', 'Place 1', 'BOTH', '2026-01-01']);
                strict_1.default.match(looked, /Tax rule for “Rent” in Place 1/u);
                strict_1.default.match(looked, /BOTH \(BOTH \(invented\)\)/u);
                strict_1.default.equal((await pool.query('SELECT FROM platform.tax_rules')).rowCount, 0, 'a rule was entered before the yes');
                await yes();
                strict_1.default.match(await listed(), /Rent\s+Place 1\s+BOTH/u);
            });
            await t.test('a rule without a kind is refused in words', async () => {
                strict_1.default.match(await add([' ', 'Place 1', 'BOTH', '2026-01-01']), /Type the kind of line/u);
            });
            await t.test('a planned rule that goes out of use is shown before the yes', async () => {
                await add(['Rent', 'Place 1', 'NONE', '2026-07-01']);
                await yes();
                const looked = await add([
                    'rent',
                    'Place 1',
                    'ONLY-A',
                    '2026-02-01',
                ]);
                strict_1.default.match(looked, /BOTH, since 2026-01-01/u);
                strict_1.default.match(looked, /The rule entered for 2026-07-01: NONE/u, 'a planned rule goes out of use without a word');
            });
            await t.test('two people at once: the second yes is told', async () => {
                const second = await person('manager');
                await add(['Rent', 'Place 1', 'BOTH', '2026-02-01'], second);
                await yes();
                strict_1.default.match(await yes(second), /Somebody else changed this after you looked at it/u, 'the second yes on one rule was taken');
                strict_1.default.match(await listed(), /ONLY-A/u);
                await add(['Rent', 'Place 1', 'BOTH', '2026-02-01']);
                await yes();
                await add(['Fee', 'Place 1', 'ONLY-A', '2026-01-01']);
                await yes();
            });
            await t.test('the rules are turned on for the invoice in Customize, and the approver reads how', () => releasing(async () => {
                await page.goto(new URL('/?customize=', app.baseUrl).href);
                const form = page.locator('form[data-tax-rules-form]');
                await form.evaluate((node) => {
                    for (let at = node; at; at = at.parentElement)
                        if (at instanceof HTMLDetailsElement)
                            at.open = true;
                });
                await form
                    .getByLabel('Place of Hires')
                    .selectOption({ label: 'Handed over at' });
                for (const [name, kind] of [
                    ['time_rates', 'Rent'],
                    ['cover', 'Fee'],
                ])
                    await form
                        .getByLabel(new RegExp(`“${name}”`, 'u'))
                        .fill(kind);
                await form
                    .getByRole('button', { name: 'Preview change' })
                    // The whole application is compiled before the preview.
                    .click({ timeout: 240_000 });
                await page.waitForLoadState('load');
                const preview = await page.locator('body').innerText();
                for (const sentence of [
                    /“Handed over at” of Hires, else “Place” on the invoice/u,
                    /takes its tax code from the company's own tax rules/u,
                    /drafts its lines .* as “Rent”|drafts its lines as “Rent”/u,
                ])
                    strict_1.default.match(preview, sentence);
                let html = await page.content();
                for (const action of ['approve', 'activate']) {
                    const answers = (0, rate_hires_js_1.controls)(html, `name="action" value="${action}"`);
                    const url = new URL('/?customize=', app.baseUrl);
                    html = await (await fetch(url, {
                        method: 'POST',
                        headers: {
                            cookie: 'northstar-demo-actor=manager',
                            origin: url.origin,
                        },
                        body: new URLSearchParams(answers),
                    })).text();
                }
                strict_1.default.match(html, /live/iu);
            }));
            await t.test('the invoice says which rule gave each line its code, and issues by it', async () => {
                const on = await hire(tax_rules_world_js_1.RULED_HIRES, AGREED, 90, party);
                await rules.change(tax_rules_world_js_1.HIRE_TYPE, on.recordId, {
                    [tax_rules_world_js_1.HANDED_OVER]: 'Place 1',
                });
                await on.out(null);
                await on.elapsed(18 * rate_hires_js_1.DAY);
                await on.generate();
                const { invoice } = (await on.lines())[0];
                await books.date(invoice, '2026-06-01');
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', `northstar.app:surface.${sales_tax_world_js_1.INVOICE}_detail`);
                url.searchParams.set('record', invoice);
                url.searchParams.set(`northstar.app:parameter.${sales_tax_world_js_1.INVOICE}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                await page.goto(url.href);
                const why = page.locator('[data-known="northstar.tax:source.codes"]');
                strict_1.default.match(await why.innerText(), /As it stands now/u);
                const text = (await why.innerText()).replace(/\s+/gu, ' ');
                strict_1.default.match(text, /Rent BOTH Tax A 10 %, Tax B 4 %\. Rent, Place 1, rule from 2026-02-01/u, 'the page of a draft does not say why a line has its code');
                strict_1.default.match(text, /Fee ONLY-A Tax A 10 %\. Fee, Place 1, rule from 2026-01-01/u);
                /** A button by its words, also one kept behind a menu. */
                const press = async (name) => {
                    const button = page
                        .locator('main button, main a')
                        .filter({ hasText: name });
                    await button.first().evaluate((node) => {
                        for (let at = node; at; at = at.parentElement)
                            if (at instanceof HTMLDetailsElement)
                                at.open = true;
                    });
                    await button.first().click();
                    await page.waitForLoadState('load');
                };
                await press(/^\s*Issue\s*$/u);
                strict_1.default.match(await said(), /1,?250\.00/u);
                await press(/^\s*Confirm Issue\s*$/u);
                strict_1.default.match(await said(), /Issue complete\./u);
                await page.goto(url.href);
                strict_1.default.match(await why.innerText(), /As it was when the invoice was issued/u);
                strict_1.default.deepEqual((await tax.figure(sales_tax_world_js_1.INVOICE, invoice)).slice(0, 3), [
                    '1100.00',
                    '150.00',
                    '1250.00',
                ]);
            });
        }
        finally {
            await browser.close();
        }
    }, { more: [sales_tax_world_js_1.TAX_ON[0], tax_rules_world_js_1.PLACE_FIELD] });
});
