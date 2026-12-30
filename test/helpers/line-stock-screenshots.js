"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PARTS-FROM-STOCK slice 1: screenshots of the whole repair order page at
 * 1280 and 390 wide (docs/execution/screenshots/PARTS-FROM-STOCK-1/):
 * before taking, the take review, after (the slip Taken), and the refusal
 * for not enough stock. Run: node --import tsx test/helpers/line-stock-screenshots.ts
 */
const node_fs_1 = require("node:fs");
const node_module_1 = require("node:module");
const { chromium } = (0, node_module_1.createRequire)(__filename)('playwright');
const closing_on_failure_js_1 = require("./closing-on-failure.js");
const postgres_js_1 = require("./postgres.js");
const line_stock_world_js_1 = require("./line-stock-world.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const OUT = 'docs/execution/screenshots/PARTS-FROM-STOCK-1';
const DETAIL = 'northstar.app:surface.custom_repair_order_detail';
const SLIP_DETAIL = 'northstar.app:surface.custom_repair_order_lines_stock_slip_detail';
async function shoot(page, name) {
    for (const width of [1280, 390]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(150);
        await page.screenshot({
            path: `${OUT}/${name}-${String(width)}.png`,
            fullPage: true,
        });
    }
    await page.setViewportSize({ width: 1280, height: 900 });
}
async function pressCommand(page, label) {
    const target = page.locator('main button', { hasText: label }).first();
    if (!(await target.isVisible())) {
        // Record actions sit in the page's "More" menu (a disclosure).
        await page
            .locator('summary[aria-label="More record actions"]')
            .first()
            .click();
    }
    await target.click();
    await page.waitForLoadState('networkidle');
}
void (0, postgres_js_1.withEphemeralPostgres)('line-stock-screens', async ({ connection, pool }) => {
    (0, node_fs_1.mkdirSync)(OUT, { recursive: true });
    const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'line-stock-screens');
    const browser = await (0, closing_on_failure_js_1.closingOnFailure)(() => w.close(), () => chromium.launch());
    try {
        const context = await browser.newContext({ deviceScaleFactor: 2 });
        const url = new URL(w.app.baseUrl);
        await context.addCookies([
            {
                name: 'northstar-demo-actor',
                value: 'manager',
                domain: url.hostname,
                path: '/',
            },
        ]);
        const page = await context.newPage();
        globalThis.lastPage = page;
        const open = async (surface, record) => {
            // The record page's company is its get query's scope parameter.
            const scope = surface
                .replace(':surface.', ':parameter.')
                .replace(/_detail$/u, '_get_legal_entity_scope');
            await page.goto(`${w.app.baseUrl}/?surface=${encodeURIComponent(surface)}&record=${record}&${encodeURIComponent(scope)}=${agent_world_js_1.COMPANY}`);
            await page.waitForLoadState('networkidle');
        };
        const rp4 = await w.order('RP-4', [
            { description: 'Hydraulic hose', qty: '2', item: w.item, price: '85' },
            { description: 'Labour', qty: '1.5', item: w.labour, price: '135' },
            { description: 'Shop supplies', qty: '1', price: '12' },
        ]);
        await open(DETAIL, rp4.recordId);
        await shoot(page, '1-before');
        // Take parts from stock: the record's action prepares the slip
        // (Review, then Confirm). Nothing leaves stock here.
        await pressCommand(page, /Take parts from stock/u);
        for (const step of [/Review/u, /Confirm/u]) {
            const button = page.locator('main button', { hasText: step }).first();
            await button.waitFor();
            await button.click();
            await page.waitForLoadState('networkidle');
        }
        await page
            .locator('main', { hasText: /: done/u })
            .first()
            .waitFor();
        const [slip] = await w.slips(rp4.recordId);
        if (!slip)
            throw new Error('no slip was prepared');
        // The record's panel: the slip is Ready; its row opens the slip page,
        // where the kernel's review lets a person confirm the stock move.
        await open(DETAIL, rp4.recordId);
        await shoot(page, '2-slip-ready');
        const openSlip = page
            .locator('main button, main a', { hasText: /Open parts slip/u })
            .first();
        await openSlip.waitFor();
        await openSlip.click();
        await page.waitForLoadState('networkidle');
        await page.locator('main', { hasText: slip.name }).first().waitFor();
        await pressCommand(page, /^Take from stock$/u);
        const review = page
            .locator('main button', { hasText: /Confirm/u })
            .first();
        await review.waitFor();
        await shoot(page, '3-take-review');
        await review.click();
        await page.waitForLoadState('networkidle');
        await page
            .locator('main', { hasText: /complete/u })
            .first()
            .waitFor();
        await open(DETAIL, rp4.recordId);
        await shoot(page, '4-after');
        // Not enough stock: 20 of an item the van holds 8 of.
        const rp8 = await w.order('RP-8', [
            { description: 'Hydraulic hose', qty: '20', item: w.item, price: '85' },
        ]);
        w.succeeded(await w.take(rp8.recordId));
        const [short] = await w.slips(rp8.recordId);
        await open(SLIP_DETAIL, short.id);
        await pressCommand(page, /^Take from stock$/u);
        const confirm = page
            .locator('main button', { hasText: /Confirm/u })
            .first();
        await confirm.waitFor();
        await confirm.click();
        await page.waitForLoadState('networkidle');
        await page
            .locator('body', { hasText: /Not enough stock/u })
            .first()
            .waitFor();
        await shoot(page, '5-not-enough-stock');
    }
    catch (error) {
        console.error('PAGE', await globalThis.lastPage?.content?.());
        throw error;
    }
    finally {
        await browser.close();
        await w.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME);
