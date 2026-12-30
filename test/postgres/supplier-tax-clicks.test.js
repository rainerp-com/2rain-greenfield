"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-77 (estimate 600 s)
/**
 * SALES-TAX-T7A clicked in a real browser: the owner of a business that buys
 * goods turns sales tax on for supplier bills and gives the journal its tax
 * fields, both on Customize; types the tax a bill prints, reads what will be
 * booked and issues it; and posts a payment of that tax by hand. Every rate
 * and number is invented: tax A is 10 %, claimed in full.
 */
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const postgres_js_1 = require("../helpers/postgres.js");
const supplier_credit_design_js_1 = require("../helpers/supplier-credit-design.js");
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const supplier_tax_clicks_js_1 = require("../helpers/supplier-tax-clicks.js");
(0, node_test_1.default)('SALES-TAX-T7A clicks', { timeout: 900_000 }, async (t) => {
    const slug = 'supplier-tax-clicks';
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ pool, connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            tenantSlug: slug,
            seedProfile: 'distributor',
            compiledApplication: (0, supplier_credit_design_js_1.supplierCreditApplication)().compiled,
        });
        const installed = [
            test_1.chromium.executablePath(),
            '/opt/pw-browsers/chromium',
            '/usr/bin/google-chrome',
        ].find((path) => (0, node_fs_1.existsSync)(path));
        const browser = await test_1.chromium.launch({
            ...(installed ? { executablePath: installed } : {}),
        });
        try {
            const world = await (0, supplier_credit_world_js_1.prepare)(app.runtime, pool, databaseUrl, String(c.database), slug, true, true);
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(480_000); // Approving checks the whole release: minutes on a small machine.
            await (0, supplier_tax_clicks_js_1.supplierTaxClicks)(t, page, app.baseUrl, world);
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
