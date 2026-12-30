"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-52 (estimate 658 s)
/**
 * DELIVER-UNIT-1 clicked in a real browser. The owner chooses in Customize that
 * finishing a job also hands the booked unit over, and that finishing another
 * one takes it back, reads that stock moves with it, approves and activates
 * each. Then a person presses the job's own button, reads which unit moves,
 * from where to where and from when, once with the real time it went out, says
 * yes, and the unit, the booking and the job have moved together.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = require("node:test");
const test_1 = require("@playwright/test");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const delivered_unit_fixture_js_1 = require("../helpers/delivered-unit-fixture.js");
const delivered_unit_world_js_1 = require("../helpers/delivered-unit-world.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
(0, node_test_1.test)('the owner clicks the step together, and a person delivers and collects a unit with it', async () => {
    await (0, agent_world_js_1.withAgentWorlds)('delivered-unit-clicks', async (worlds) => {
        const world = await worlds.fresh('delivered-clicks');
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        const at = {
            databaseUrl: world.databaseUrl,
            tenantSlug: world.tenantSlug,
            compiledApplication: world.compiledApplication,
        };
        // FIXTURE: the record types and the booked, stocked unit stand already.
        const opened = await (0, composition_root_js_1.openCustomizeService)(at);
        try {
            for (const change of [
                (0, index_js_1.draftStockedBooking)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), 'Visit', {
                    record: 'Equipment',
                    itemLink: 'Stock item',
                    homeLink: 'Available at',
                    outLink: 'Out at',
                    lateDays: 3,
                }),
                { kind: 'changeSet', patches: (0, delivered_unit_fixture_js_1.jobTypes)() },
            ]) {
                const drafted = await opened.service.draft(change, 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await opened.service.approve(drafted.patchId);
                await opened.service.activate(drafted.patchId);
            }
        }
        finally {
            await opened.close();
        }
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...at, port: 0 });
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const press = async (name) => {
                // By the text on it: "Next action: Complete" is what a reader hears.
                const button = page
                    .locator('main')
                    .locator('button, a')
                    .filter({
                    visible: true,
                    hasText: typeof name === 'string'
                        ? new RegExp(`^\\s*${name}\\s*$`, 'u')
                        : name,
                })
                    .first();
                await button.waitFor().catch(async () => {
                    strict_1.default.fail(`no ${String(name)}: ${(await said()).slice(0, 2500)}`);
                });
                await button.click({ timeout: 180_000 });
                await page.waitForLoadState('load', { timeout: 180_000 });
                return said();
            };
            for (const [type, step] of [
                ['Delivery', 'Hand over Equipment'],
                ['Pickup', 'Return Equipment'],
            ]) {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form', {
                    has: page.locator('legend', {
                        hasText: `A move on ${type} also does a step on a linked record`,
                    }),
                });
                await form.evaluate((element) => {
                    for (let up = element; up; up = up.parentElement)
                        if (up instanceof HTMLDetailsElement)
                            up.open = true;
                });
                await form
                    .locator('select[name="move"]')
                    .selectOption({ label: 'Complete · Open → Completed' });
                await form.locator('select[name="step"]').selectOption({
                    label: `${step} on the Visit (Visit), and its stock moves with it`,
                });
                await form
                    .getByRole('button', { name: 'Review linked step' })
                    .click({ timeout: 180_000 });
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /its stock moves with it: one unit/u);
                await press('Approve');
                await press('Activate now');
            }
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin, {
                role: 'equipment',
                values: {},
            });
            const j = (0, delivered_unit_world_js_1.jobsWorld)(world, admin);
            const s = await u.stockedUnit();
            const v = await u.confirmedVisit(s.unit);
            const finish = async (type) => {
                const { recordId } = await j.job(type, v.visit);
                await page.goto(`${app.baseUrl}/?surface=northstar.app:surface.custom_${type}_list`);
                await page.locator(`main a[href*="${recordId}"]`).first().click();
                await page.waitForLoadState('load');
                return press('Complete');
            };
            const out = await finish('delivery');
            strict_1.default.match(out, /Stock: 1 EA of .+ moves from .+ to .+\./u);
            strict_1.default.deepEqual(await u.sides(s), [1, 0], 'the review moved it');
            strict_1.default.equal((await u.booked(v.bookingId)).state, 'confirmed');
            // The driver presses it later than it left: the page takes the real time.
            const next = Math.floor(Date.now() / 60_000 + 1) * 60_000;
            await page.waitForTimeout(next - Date.now() + 1_500);
            const left = u.local(0);
            await page.locator('input[name="bookingWhen"]').fill(left);
            await page
                .locator('input[name="bookingWhenNote"]')
                .fill('Pressed back at the office');
            // Confirm at once: the time was not read back yet, so nothing is done.
            const told = await press(/^\s*Confirm/u);
            strict_1.default.match(told, /Nothing was confirmed yet/u);
            strict_1.default.ok(told.includes(`at ${left.slice(11)}`), told.slice(0, 2500));
            strict_1.default.equal(await page.locator('input[name="bookingWhen"]').inputValue(), left, 'the typed time was dropped');
            strict_1.default.deepEqual(await u.sides(s), [1, 0], 'an unread time moved it');
            strict_1.default.equal((await u.booked(v.bookingId)).state, 'confirmed');
            const stated = await press('Use this time');
            strict_1.default.ok(stated.includes(`at ${left.slice(11)}`), stated.slice(0, 2500));
            strict_1.default.deepEqual(await u.sides(s), [1, 0], 'the time alone moved it');
            await press(/^\s*Confirm/u);
            strict_1.default.deepEqual(await u.sides(s), [0, 1]);
            strict_1.default.equal((await u.booked(v.bookingId)).state, 'inUse');
            const { rows: times } = await admin.query(`SELECT DISTINCT to_char(h.effective_at AT TIME ZONE c.time_zone,'YYYY-MM-DD"T"HH24:MI') AS hire,
                to_char(m.effective_at AT TIME ZONE c.time_zone,'YYYY-MM-DD"T"HH24:MI') AS stock
           FROM platform.booking_history h
           JOIN platform.inventory_document_grants g ON g.reviewed#>>'{custody,bookingId}'=h.booking_id::text
           JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(g.tenant_id,g.environment_id,g.company_id,g.transaction_id)
           CROSS JOIN platform.inventory_tenant_calendars c
          WHERE h.booking_id=$1 AND h.after_fact->>'state'='inUse'`, [v.bookingId]);
            strict_1.default.deepEqual(times, [{ hire: left, stock: left }]);
            const back = await finish('pickup');
            strict_1.default.match(back, /Stock: 1 EA of .+ moves from .+ to .+\./u);
            await press(/^\s*Confirm/u);
            strict_1.default.deepEqual(await u.sides(s), [1, 0]);
            strict_1.default.equal((await u.booked(v.bookingId)).state, 'returned');
        }
        finally {
            await browser.close();
            await app.close();
            await admin.end();
            await world.close();
        }
    });
});
