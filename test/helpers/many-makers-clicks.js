"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withManyMakersClicks = withManyMakersClicks;
/** MANY-MAKERS-1: what an owner does by clicking, on Customize and on a record. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const many_makers_fixture_js_1 = require("./many-makers-fixture.js");
const many_makers_world_js_1 = require("./many-makers-world.js");
const postgres_js_1 = require("./postgres.js");
const NS = 'northstar.app:';
/** The signed-in owner's browser on the design of `many-makers-fixture.ts`. */
async function withManyMakersClicks(slug, run) {
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection: c, pool }) => {
        const authored = (0, many_makers_fixture_js_1.designed)([
            ...(0, many_makers_fixture_js_1.manyMakersDesign)().slice(0, 3),
            (0, many_makers_fixture_js_1.bill)('Bill hours', 'hours', 'work'),
            (0, many_makers_fixture_js_1.raiseRequest)('Request help', 'hours', 'work'),
            { kind: 'changeSet', patches: (0, many_makers_fixture_js_1.linkedTypes)() },
        ]);
        const options = {
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            tenantSlug: slug,
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored)),
            port: 0,
        });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        });
        try {
            const w = await (0, many_makers_world_js_1.arranged)(app.runtime, pool, String(c.database));
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            /** Fills one form of the Customize page and puts it live. */
            const change = async (title, button, fill) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page
                    .locator('form', {
                    has: page.getByText(title, { exact: true }),
                })
                    .last();
                await form.evaluate((node) => {
                    for (let at = node.parentElement; at; at = at.parentElement)
                        if (at instanceof HTMLDetailsElement)
                            at.open = true;
                });
                await fill(form);
                await form
                    .getByRole('button', { name: button })
                    .click({ timeout: 120_000 });
                await page.waitForLoadState('load');
                const review = await said();
                for (const step of ['Approve', 'Activate now']) {
                    const next = page
                        .getByRole('button', { name: step, exact: true })
                        .first();
                    await next.waitFor().catch(async () => {
                        strict_1.default.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
                    });
                    await next.click({ timeout: 120_000 });
                    await page.waitForLoadState('load', { timeout: 180_000 });
                }
                return review;
            };
            /** Presses a button on a record's own page; what its review said. */
            const open = (local, id) => page.goto(`${app.baseUrl}/?surface=${encodeURIComponent(`${NS}surface.custom_${local}_detail`)}&record=${id}&${encodeURIComponent(`${NS}parameter.custom_${local}_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`);
            const press = async (local, id, action) => {
                await open(local, id);
                const start = page
                    .locator(`button[data-action-id$="action.${action}"]`)
                    .first();
                await start.waitFor({ state: 'attached' });
                if (!(await start.isVisible()))
                    await page
                        .locator('details.composition-record-actions > summary')
                        .click();
                await start.click();
                await page.waitForLoadState('load');
                const stage = (value) => page.locator(`button[name="taskStage"][value="${value}"]`).last();
                await stage('prepare').click();
                await stage('confirm').waitFor();
                const review = await said();
                await stage('confirm').click();
                await stage('confirm').waitFor({ state: 'detached' });
                return { review, result: await said() };
            };
            await run({
                w,
                change,
                press,
                read: async (local, id) => {
                    await open(local, id);
                    return said();
                },
                rollback: () => opened.service.rollback(),
            });
        }
        finally {
            await browser.close();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
