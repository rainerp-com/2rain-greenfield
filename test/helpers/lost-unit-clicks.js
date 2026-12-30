"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.lostBrowser = lostBrowser;
exports.chooseUndo = chooseUndo;
exports.lostJourney = lostJourney;
/**
 * LOST-UNIT-1B in a real browser: a person reports a hired unit lost on the
 * order's own page, reads every figure, says yes, finds the invoice and what
 * the later order says, and takes it all back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const test_1 = require("@playwright/test");
const lost_unit_world_js_1 = require("./lost-unit-world.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
async function lostBrowser(baseUrl) {
    const browser = await test_1.chromium.launch({
        ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    });
    const context = await browser.newContext();
    await context.addCookies([
        { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
    ]);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
    const press = async (name) => {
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
    const open = async (type, recordId) => {
        await page.goto(`${baseUrl}/?surface=northstar.app:surface.${type}_list`);
        await page.locator(`main a[href*="${recordId}"]`).first().click();
        await page.waitForLoadState('load');
        return said();
    };
    return { browser, page, said, press, open, baseUrl };
}
/** The owner says in Customize what “Undo report lost” takes back. */
async function chooseUndo({ page, said, press, baseUrl }) {
    await page.goto(`${baseUrl}/?customize`);
    const form = page.locator('form', {
        has: page.locator('legend', {
            hasText: 'A move on Rental orders also does a step on a linked record',
        }),
    });
    await form.evaluate((element) => {
        for (let up = element; up; up = up.parentElement)
            if (up instanceof HTMLDetailsElement)
                up.open = true;
    });
    await form
        .locator('select[name="move"]')
        .selectOption({ label: 'Undo report lost · Lost → Agreed' });
    await form
        .locator('select[name="step"]')
        .selectOption({ label: 'Take back Report lost, after Undo report lost' });
    await form
        .getByRole('button', { name: 'Review linked step' })
        .click({ timeout: 180_000 });
    await page.waitForLoadState('load');
    strict_1.default.match(await said(), /It takes back, all of it or none/u);
    await press('Approve');
    await press('Activate now');
}
async function lostJourney(w, { page, press, open }, shot) {
    const unit = await w.unit('Loader 1');
    const rental = await w.out('Hire 1', unit, 10);
    const later = await w.agreedRental(w.make, 'Later hire', (0, lost_unit_world_js_1.at)(20), (0, lost_unit_world_js_1.at)(25));
    await w.book(later, unit, (0, lost_unit_world_js_1.at)(20), (0, lost_unit_world_js_1.at)(25));
    const stock = await w.stock();
    const known = new Set((await w.bills()).map(({ id }) => id));
    await open(three_in_one_setup_js_1.TYPES.rental, rental);
    await press('Report lost');
    await page.getByLabel('Lost on').fill(w.day(-3));
    await shot?.(page, 'asked');
    const read = await press(/^\s*(?:Review|Continue|Next)/u);
    await shot?.(page, 'review');
    for (const words of [
        /Loader 1 is out since/u,
        /It is booked for later: Rental orders Later hire/u,
        /11825\.00/u,
        /9400\.00/u,
        /Loader 1 11,300\.00 CAD/u,
        /25\.00 CAD/u,
        /weekly rate 400\.00 \+ daily rate 100\.00.* 500\.00 CAD/u,
        /do Write off on what is booked\. Fleet units Loader 1 becomes “Lost”/u,
        /add a line for it to Losses/u,
    ])
        strict_1.default.match(read, words);
    strict_1.default.deepEqual(await w.stock(), stock, 'the review moved it');
    await press(/^\s*Confirm/u);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'lost');
    const done = await open(three_in_one_setup_js_1.TYPES.rental, rental);
    await shot?.(page, 'done');
    strict_1.default.match(done, /“Undo report lost” takes all of it back at once/u);
    strict_1.default.match(done, /Fleet unit is lost: Loader 1 was out from/u);
    strict_1.default.match(await open(three_in_one_setup_js_1.TYPES.rental, later), /Needs another Fleet unit: Loader 1 is lost/u);
    await shot?.(page, 'later');
    const [bill] = await w.bills(known);
    strict_1.default.equal(Number(bill.total), 11825);
    strict_1.default.match(await open(three_in_one_setup_js_1.TYPES.invoice, bill.id), /11,?825\.00/u);
    await open(three_in_one_setup_js_1.TYPES.rental, rental);
    const back = await press('Undo report lost');
    await shot?.(page, 'undo');
    strict_1.default.match(back, new RegExp(`${bill.number} is made void`, 'u'));
    await press(/^\s*Confirm/u);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.rental, rental), 'agreed');
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
    strict_1.default.deepEqual(await w.stock(), stock);
    strict_1.default.equal((await w.bills(known))[0].state, 'void');
}
