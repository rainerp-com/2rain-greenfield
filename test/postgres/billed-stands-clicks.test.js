"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-326 (estimate 130 s)
/**
 * BILLED-STANDS-1, clicked in a real browser on the record's own page: Cancel
 * is refused by the bill's number, an agreed price takes the other bill
 * buttons away, and work billed to 40 % is closed by whoever says why the
 * rest will never be billed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const billed_stands_fixture_js_1 = require("../helpers/billed-stands-fixture.js");
const billed_stands_world_js_1 = require("../helpers/billed-stands-world.js");
const proof2_make_contract_js_1 = require("../helpers/proof2-make-contract.js");
const proof2_make_deal_js_1 = require("../helpers/proof2-make-deal.js");
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
(0, node_test_1.default)('billed work, on its page', { timeout: 900_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('billed-stands-clicks', billed_stands_fixture_js_1.STANDS_STEPS, async (w) => {
    const o = await (0, billed_stands_world_js_1.standsWorld)(w);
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
        const visit = async (type, id) => {
            await page.goto(o.urlOf(type, id).href);
            return said();
        };
        const press = async (name) => {
            const button = page
                .locator('main')
                .locator('button, a')
                .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') });
            // What does not fit is behind "More".
            if (!(await button.first().isVisible()))
                await page
                    .locator('main summary', { hasText: 'More' })
                    .first()
                    .click();
            await button.first().click();
            await page.waitForLoadState('load');
            return said();
        };
        const offered = (name) => page
            .locator('main')
            .locator('button, a')
            .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') })
            .count();
        const loaner = await o.create(billed_stands_fixture_js_1.LOANER, { name: 'Loaner 1' });
        const one = await o.repair('Pump', ['54'], '2000', { loaner });
        await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'open');
        const bill = await o.issue((await o.billAgreed(one, '40')).documentId);
        const number = await o.number(bill);
        // Here, and not beside the other rules, because which of the two is first
        // is chance: a control must go red each time for the same tests.
        await t.test('Issue and Cancel at one moment: exactly one goes through', async () => {
            for (const later of [0, 30, 60, 120, 240, 480]) {
                const { id } = await o.repair(`Race ${String(later)}`, ['50']);
                await o.move(billed_stands_fixture_js_1.REPAIR, id, 'open');
                const draft = (await o.billCosts(id)).documentId;
                const both = await Promise.all([
                    (0, proof2_make_deal_js_1.refused)(o.issue(draft)),
                    new Promise((go) => setTimeout(go, later)).then(() => o.go(id, 'cancel')),
                ]);
                strict_1.default.equal(both.filter((said) => said === 'done').length, 1, `${String(later)} ms: ${both.join(' | ')}`);
            }
        });
        await t.test('the same race where the button names no stages', async () => {
            for (const later of [0, 60, 240]) {
                const { id } = await o.repair(`Time ${String(later)}`, []);
                await o.move(billed_stands_fixture_js_1.REPAIR, id, 'open');
                await o.clocked(id, 60);
                const draft = (await o.billTime(id)).documentId;
                const both = await Promise.all([
                    (0, proof2_make_deal_js_1.refused)(o.issue(draft)),
                    new Promise((go) => setTimeout(go, later)).then(() => o.go(id, 'cancel')),
                ]);
                strict_1.default.equal(both.filter((said) => said === 'done').length, 1, `${String(later)} ms: ${both.join(' | ')}`);
            }
        });
        await t.test('Cancel is refused and names the bill', async () => {
            await visit(billed_stands_fixture_js_1.REPAIR, one.id);
            await press('Cancel');
            const text = await press('Confirm Cancel');
            strict_1.default.match(text, new RegExp(`“Cancel” cannot go ahead: issued bill ${number} stands on this record`, 'u'));
            strict_1.default.equal(await o.state(billed_stands_fixture_js_1.REPAIR, one.id), 'open');
        });
        await t.test('beside an agreed price only its own button is there', async () => {
            const text = await visit(billed_stands_fixture_js_1.REPAIR, one.id);
            strict_1.default.match(text, /has an agreed price \(Agreed price\)/u);
            strict_1.default.equal(await offered('Bill agreed price'), 1);
            for (const other of ['Bill costs', 'Bill time'])
                strict_1.default.equal(await offered(other), 0, `${other} is offered`);
        });
        await t.test('Close asks why the rest will never be billed', async () => {
            await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'complete');
            await visit(billed_stands_fixture_js_1.REPAIR, one.id);
            const asked = await press('Close');
            strict_1.default.match(asked, /Not billed yet: CAD 1,200\.00 of Agreed price \(40 % is billed\)/u);
            await page
                .getByLabel(/^Why will this never be billed\?/u)
                .fill('The customer stopped');
            await press('Go on');
            await press('Confirm Close');
            strict_1.default.equal(await o.state(billed_stands_fixture_js_1.REPAIR, one.id), 'closed');
            strict_1.default.equal((await o.keptRest(one.id)).length, 1);
            strict_1.default.equal(await o.state(proof2_make_contract_js_1.BILL, bill), 'open', 'nothing is credited');
        });
        await t.test('also where closing moves another record', async () => {
            await o.move(billed_stands_fixture_js_1.REPAIR, one.id, 'open_again');
            await visit(billed_stands_fixture_js_1.REPAIR, one.id);
            const asked = await press('Close and take back');
            strict_1.default.match(asked, /Not billed yet: CAD 1,200\.00/u);
            await page
                .getByLabel(/^Why will this never be billed\?/u)
                .fill('Still stopped');
            await press('Go on');
            await page
                .locator('main')
                .getByRole('button', { name: /^Confirm/u })
                .first()
                .click();
            await page.waitForLoadState('load');
            strict_1.default.equal(await o.state(billed_stands_fixture_js_1.REPAIR, one.id), 'closed');
            strict_1.default.equal(await o.state(billed_stands_fixture_js_1.LOANER, loaner), 'back');
            strict_1.default.equal((await o.keptRest(one.id)).length, 2);
        });
        await t.test('where no stage is marked, the page says it and lets go', async () => {
            const part = await o.phase('South', '2000', '40');
            await visit(billed_stands_fixture_js_1.PHASE, part.id);
            strict_1.default.match(await press('Close'), /Not billed yet: CAD 1,200\.00 of South \(40 % is billed\)\. You can still confirm\./u);
            await press('Confirm Close');
            strict_1.default.equal(await o.state(billed_stands_fixture_js_1.PHASE, part.id), 'closed');
            await visit(billed_stands_fixture_js_1.PHASE, part.id);
            strict_1.default.match(await press('Back to quote'), new RegExp(`Issued bill ${await o.number(part.bill)} stands on this record .* You can still confirm`, 'u'));
            await press('Confirm Back to quote');
            strict_1.default.equal(await o.state(billed_stands_fixture_js_1.PHASE, part.id), 'new');
        });
        await t.test('a draft from before the agreed price leaves by its own button', async () => {
            const early = await o.repair('Early', ['54']);
            await o.move(billed_stands_fixture_js_1.REPAIR, early.id, 'open');
            await o.billCosts(early.id);
            await o.create(billed_stands_fixture_js_1.AGREED, { line_number: '1', work: 'Agreed price', agreed: '150' }, { parent: early.id });
            strict_1.default.match(await visit(billed_stands_fixture_js_1.REPAIR, early.id), /What “Bill costs” drafted before is still on a draft bill\. Press it to take it off/u);
            strict_1.default.equal(await offered('Bill time'), 0);
            await press('Bill costs');
            await press('Review Bill costs');
            await page
                .locator('main')
                .getByRole('button', { name: /^Confirm/u })
                .first()
                .click();
            await page.waitForLoadState('load');
            strict_1.default.match(await said(), /Removed Cost 1 on Early from its open invoice\. Early has an agreed price/u);
            await visit(billed_stands_fixture_js_1.REPAIR, early.id);
            strict_1.default.equal(await offered('Bill costs'), 0, 'its line is off');
        });
    }
    finally {
        await browser.close();
    }
}));
