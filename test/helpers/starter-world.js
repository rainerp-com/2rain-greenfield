"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withStarterWorld = withStarterWorld;
/**
 * STARTER-2: the ordinary local server with a company nothing is entered in,
 * its database, and browsers for the people who work there.
 */
const node_fs_1 = require("node:fs");
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const postgres_js_1 = require("./postgres.js");
async function withStarterWorld(name, run, 
/** A release that is installed already; else the shipped application. */
compiledApplication, 
/** The ready-made companies; else the ones shipped with the release. */
starters) {
    await (0, postgres_js_1.withEphemeralPostgres)(name, async ({ connection: c, pool }) => {
        const server = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: name,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...(compiledApplication ? { compiledApplication } : {}),
            ...(starters ? { starters } : {}),
            ...server,
            port: 0,
            seedProfile: 'blank',
        });
        let browser;
        try {
            // GitHub's database jobs have the system's Chrome, not Playwright's own.
            const opened = (browser = await test_1.chromium.launch((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}));
            const person = async (actor) => {
                const context = await opened.newContext();
                await context.addCookies([
                    { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(30_000);
                await page.goto(app.baseUrl);
                const o = (0, owner_clicks_js_1.ownerClicks)(page, app.baseUrl, 'http://identity.invalid');
                await o.watch();
                return { o, page };
            };
            const principal = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => view.principalId);
            await run({ app, pool, server, person, principal });
        }
        finally {
            await browser?.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
