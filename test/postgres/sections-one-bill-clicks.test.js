"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-578 (estimate 200 s)
/**
 * SECTIONS-ONE-BILL-1 clicked in a real browser: a person makes the work orders
 * of a job with one press and reads first for which sections and how many
 * lines go with them, bills two sections up to a percent, and finds both on one
 * draft.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
(0, node_test_1.default)('sections of a job, clicked', { timeout: 900_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('sections-one-bill-clicks', proof2_make_contract_js_1.CONTRACT_STEPS, async (w) => {
    await w.books();
    const o = (0, proof2_make_deal_js_1.office)(w, await w.party('Customer A'));
    const browser = await test_1.chromium.launch({
        ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    });
    try {
        const context = await browser.newContext();
        await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: w.app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const stage = (value) => page.locator(`button[name="taskStage"][value="${value}"]`).last();
        /** Opens a button of a record's page; fills its boxes; reviews; says yes. */
        const press = async (type, id, action, fill = () => Promise.resolve()) => {
            await page.goto(w.urlOf(type, id).href);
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
            await fill();
            await stage('prepare').click();
            await stage('confirm').waitFor();
            const review = await said();
            await stage('confirm').click();
            await stage('confirm').waitFor({ state: 'detached' });
            return { review, result: await said() };
        };
        const deal = await o.deal('Hall', [
            {
                name: 'North',
                agreed: '2400',
                tasks: [
                    { task: 'Weld', planned: '8.4', person: 'Ana' },
                    { task: 'Grind', planned: '1.25', person: 'Ben' },
                ],
            },
            {
                name: 'South',
                agreed: '1500',
                tasks: [{ task: 'Paint', planned: '3' }],
            },
            { name: 'Notes', agreed: '10' },
        ]);
        await o.move(proof2_make_contract_js_1.DEAL, deal.id, 'agree');
        await t.test('one press: two work orders, read by name and lines before the yes', async () => {
            const { review, result } = await press(proof2_make_contract_js_1.DEAL, deal.id, `${proof2_make_contract_js_1.DEAL}_work_orders_generate`);
            strict_1.default.match(review, /Confirm makes 2 records, one for each linked record below.*Nothing is made for Hall Notes: there are no lines to copy\..*Made for Lines copied Hall North 2 Hall South 1/u);
            strict_1.default.match(result, /Made 2, one for each linked record\. Nothing is made for Hall Notes/u);
            const north = (await o.worksOf('Hall North'))[0].recordId;
            await page.goto(w.urlOf(proof2_make_contract_js_1.WORK, north).href);
            const shown = await said();
            strict_1.default.match(shown, /Weld.*8\.4.*Ana/u);
            strict_1.default.match(shown, /Grind.*1\.25.*Ben/u);
        });
        await t.test('two sections billed: one draft of 3,900.00', async () => {
            const bills = [];
            for (const { id } of deal.sections.slice(0, 2)) {
                await o.move(proof2_make_contract_js_1.SECTION, id, 'start_work');
                const { result } = await press(proof2_make_contract_js_1.SECTION, id, `${proof2_make_contract_js_1.SECTION}_bill_generate`, () => page.getByLabel(/up to/iu).first().fill('100'));
                bills.push(result);
            }
            strict_1.default.doesNotMatch(bills[0], /belong together/u);
            strict_1.default.match(bills[1], /It stands on the draft bill .*of CAD 3900\.00.*\. CAD 2400\.00 of that bills other records that belong together with Hall South/u);
            const all = await o.all(proof2_make_contract_js_1.BILL);
            strict_1.default.equal(all.length, 1, 'more than one draft was made');
            await page.goto(w.urlOf(proof2_make_contract_js_1.BILL, all[0].recordId).href);
            const draft = await said();
            strict_1.default.match(draft, /2,?400\.00/u);
            strict_1.default.match(draft, /1,?500\.00/u);
        });
    }
    finally {
        await browser.close();
    }
}));
