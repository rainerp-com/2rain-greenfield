"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-457 (estimate 120 s)
/**
 * BOOKS-MONTH-1 in Chromium: a bookkeeper repeats the rent from its journal,
 * makes the month's draft, marks it ready; pays two bills with one yes; and
 * reads the cash flow statement from the company's page. Clicked throughout.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
(0, node_test_1.default)('BOOKS-MONTH-1: a normal month by clicking', { timeout: 900_000 }, async () => {
    await (0, monthly_books_world_js_1.withMonthlyBooks)('monthly-books-clicks', [(0, monthly_books_world_js_1.supplierTypes)(), (0, monthly_books_world_js_1.repeats)(), (0, monthly_books_world_js_1.ticksToPay)(), (0, source_report_designs_js_1.cashFlowReport)()], async (w) => {
        let browser;
        try {
            const rent = await w.journal((0, monthly_books_world_js_1.firstOf)(-1), 'Rent', [
                ['6000', 'D', '2000'],
                ['1010', 'C', '2000'],
            ]);
            const supplier = await w.supplier('Supplier A');
            await w.bill(supplier, 'Paper', '100', (0, monthly_books_world_js_1.firstOf)(-1));
            await w.bill(supplier, 'Cleaning', '50', (0, monthly_books_world_js_1.firstOf)(-1));
            const installed = [
                test_1.chromium.executablePath(),
                '/opt/pw-browsers/chromium',
                '/usr/bin/google-chrome',
            ].find((path) => (0, node_fs_1.existsSync)(path));
            browser = await test_1.chromium.launch({
                ...(installed ? { executablePath: installed } : {}),
            });
            const origin = w.app.baseUrl;
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: origin },
            ]);
            const tab = await context.newPage();
            const o = (0, owner_clicks_js_1.ownerClicks)(tab, origin, origin);
            const main = tab.locator('main');
            const link = (name) => main.getByRole('link', { name }).first().click();
            const shot = async (name) => {
                if (process.env.BOOKS_SHOTS)
                    await tab.screenshot({
                        path: `${process.env.BOOKS_SHOTS}/${name}.png`,
                        fullPage: true,
                    });
            };
            // The rent, from its own journal.
            await o.visit(w.recordUrl('bookkeeping_draft', rent));
            await link('Repeat this journal');
            strict_1.default.equal(await o.heading(), 'Repeat this journal');
            await main.getByLabel('Last month').fill((0, monthly_books_world_js_1.firstOf)(11).slice(0, 7));
            await shot('repeat-form');
            await o.press('Repeat it each month');
            strict_1.default.equal(await o.heading(), 'Journals that repeat');
            strict_1.default.match(await o.text(), /CAD 2,000\.00/u);
            await shot('repeat');
            await o.press('Make this draft');
            strict_1.default.match(await o.text(), /the draft is made/u);
            await link('Open the draft');
            strict_1.default.match(await o.text(), /Rent/u);
            strict_1.default.deepEqual((await w.drafts('Rent')).map((d) => d.day), [(0, monthly_books_world_js_1.firstOf)(-1), (0, monthly_books_world_js_1.firstOf)(0)]);
            // Two bills, one supplier, one yes.
            await o.visit(w.listUrl('custom_office_bill'));
            for (const box of await main.getByRole('checkbox').all())
                await box.check();
            await o.press('Pay the ticked bills');
            strict_1.default.equal(await o.heading(), 'Pay the ticked bills');
            await o.press('Read what will happen');
            strict_1.default.match(await o.text(), /more than one cash account/u);
            await main.getByLabel('1010 Bank').check();
            await o.press('Read what will happen');
            strict_1.default.match(await o.text(), /2 rows, CAD 150\.00/u);
            await shot('pay-review');
            await o.press('Confirm: Pay the ticked bills, CAD 150.00');
            strict_1.default.match(await o.text(), /Done: 2 rows, CAD 150\.00/u);
            await link(/^Pay the ticked bills \d/u);
            strict_1.default.match(await o.text(), /Settled/u);
            strict_1.default.equal((await w.books())['1010'], '-15000');
            // The statement, from the list of journals it stands beside.
            await o.visit(w.listUrl('bookkeeping_draft'));
            await link('Cash flow statement');
            strict_1.default.equal(await o.heading(), 'Cash flow statement');
            strict_1.default.match(await o.text(), /Suppliers and costs owed\s+0\.00\s+150\.00\s+-150\.00/u);
            strict_1.default.match(await o.text(), /, the same\./u);
            await main.getByLabel('Through').fill((0, monthly_books_world_js_1.firstOf)(-1));
            await main.getByLabel('From').fill((0, monthly_books_world_js_1.firstOf)(-1));
            await o.press('Show');
            strict_1.default.match(await o.text(), /0\.00 at the start, plus 0\.00 of movement|There is nothing to list/u);
            await shot('cash');
        }
        finally {
            await browser?.close();
        }
    });
});
