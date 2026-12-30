"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-283 (estimate 374 s)
/**
 * PAUSE-RENT-1 clicked in a real browser: a person turns both parts on in
 * Customize, approves and activates each, then marks the booked one as down,
 * as working again, plans the stop of the charge, takes that back, stops it
 * now, lets it go on, stops it again and returns it. Every form and button of
 * this packet is pressed on its page. What stood before it (the price, the
 * booking, the hand-over, Generate charges) is set up through the services.
 *
 * 30.00 a day, worked out by hand. Hires and machines are a test case only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const TYPE = {
    local: 'custom_machine_hires',
    label: 'Machine hires',
    tools: 'Machines',
    schedule: 'end',
    rule: 'Daily',
    units: ['day'],
    prices: ['30'],
};
const START = '2026-05-04T09:00';
(0, node_test_1.default)('PAUSE-RENT-1 clicks', { timeout: 900_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('pause-rent-clicks', [TYPE], false, async ({ app, hire, review, pool }) => {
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
            /** One form of Customize, sent, approved and put live by clicking. */
            const turnOn = async (legend, button) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form', {
                    has: page.locator('legend', { hasText: legend }),
                });
                const sentence = (await form.locator('p').innerText()).trim();
                await form.getByRole('button', { name: button }).click();
                await page.waitForLoadState('load');
                const approval = await said();
                for (const step of ['Approve', 'Activate now']) {
                    const press = page
                        .getByRole('button', { name: step, exact: true })
                        .first();
                    await press.waitFor().catch(async () => {
                        strict_1.default.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
                    });
                    await press.click({ timeout: 120_000 });
                    await page.waitForLoadState('load', { timeout: 180_000 });
                }
                return { sentence, approval };
            };
            const priced = await hire(TYPE, START, 14);
            const { status } = await priced.post((0, rate_hires_js_1.controls)((await review(priced, TYPE.prices)).html, 'confirmationGrant'));
            strict_1.default.equal(status, 303);
            await (0, hire_invoices_js_1.publishedEarlier)({ pool });
            // The test's clock is no table of a release: put away meanwhile.
            await pool.query('DROP TABLE public.booking_test_clock');
            await t.test('both are turned on in Customize', async () => {
                for (const [legend, button, words] of [
                    [
                        'Down time of Machines on a',
                        'Review down time',
                        /now changes what is charged\. Both rights exist already/u,
                    ],
                    [
                        'Stop the charge before the return: Machines on a',
                        'Review stop',
                        /stays out, with whoever has it/u,
                    ],
                ]) {
                    const { sentence, approval } = await turnOn(legend, button);
                    strict_1.default.match(sentence, words);
                    strict_1.default.ok(approval.includes(sentence), `the approver reads something else: ${approval.slice(0, 2500)}`);
                }
            });
            await pool.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
            await pool.query('INSERT INTO public.booking_test_clock VALUES (now())');
            const on = await hire(TYPE, START, 14);
            const button = (name) => page.getByRole('button', { name, exact: true });
            const open = async () => {
                await page.goto(on.url);
                return said();
            };
            /** One Task of the record's page: filled, read back, confirmed. */
            const press = async (name, fill) => {
                await open();
                await button(name).click();
                await page.waitForLoadState('load');
                for (const [label, value] of Object.entries(fill)) {
                    const box = page.getByLabel(label).first();
                    await box.fill(value).catch(async () => {
                        strict_1.default.fail(`no ${label}: ${(await page.content()).slice(-3000)}`);
                    });
                }
                await page.locator('button[value="prepare"]').click();
                await page.waitForLoadState('load');
                const shown = await said();
                const confirm = page.locator('button[value="confirm"]');
                strict_1.default.equal(await confirm.count(), 1, shown.slice(-1500));
                await confirm.click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), new RegExp(`${name}: done`, 'u'));
                return shown;
            };
            await on.out(null);
            await t.test('down on day 3, works again on day 5', async () => {
                await on.elapsed(2 * rate_hires_js_1.DAY);
                await press('Machines is down', { 'What happened': 'No pressure' });
                await on.elapsed(4 * rate_hires_js_1.DAY);
                strict_1.default.match(await open(), /2 days not charged: unit down \(since/u);
                strict_1.default.match(await press('Machines works again', {}), /2 days not charged/u);
                strict_1.default.match(await open(), /2 days not charged: unit down \(6 May/u);
            });
            await t.test('a planned stop, taken back again', async () => {
                await on.elapsed(5 * rate_hires_js_1.DAY);
                strict_1.default.match(await press('Stop the charge for Machines', {
                    When: '2026-05-12T09:00',
                    Why: 'Fetch it on Tuesday',
                }), /Nothing is charged from then on\. It stays out/u);
                strict_1.default.match(await press('Charge Machines again', {}), /is taken back: the charge goes on\./u);
                strict_1.default.doesNotMatch(await open(), /charge stop/u);
            });
            await t.test('stopped now, returned three days later', async () => {
                await on.elapsed(9 * rate_hires_js_1.DAY);
                await press('Stop the charge for Machines', { Why: 'Done with it' });
                await on.elapsed(12 * rate_hires_js_1.DAY);
                strict_1.default.match(await open(), /3 days not charged: charge stopped/u);
                const back = await press('Return Machines', {});
                strict_1.default.match(back, /3 days not charged: charge stopped/u);
                // Out 12 days, 2 down and 3 stopped: 7 days at 30.00.
                const shown = await on.generate();
                strict_1.default.match(shown, /2 days not charged: unit down/u);
                strict_1.default.match(shown, /3 days not charged: charge stopped/u);
                strict_1.default.deepEqual((await on.lines()).map((line) => line.cents), ['21000']);
            });
        }
        finally {
            await browser.close();
        }
    }, { onTestClock: true });
});
