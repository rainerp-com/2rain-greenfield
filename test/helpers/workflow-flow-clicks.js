"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.flowClicks = flowClicks;
/**
 * CODE-FLOW-1 in Chromium: the owner puts what a workflow proposes on the page
 * of a zibbet by clicking in Customize, the page of an outing gets the same, and the shop answers there: yes to the move, no to the levy.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const owner_clicks_js_1 = require("./owner-clicks.js");
const workflow_flow_levy_js_1 = require("./workflow-flow-levy.js");
const workflow_flow_pages_js_1 = require("./workflow-flow-pages.js");
const LONG = 180_000;
async function flowClicks(t, desk, origin, saved) {
    const at = (0, workflow_flow_levy_js_1.trade)(desk);
    const installed = [
        test_1.chromium.executablePath(),
        '/opt/pw-browsers/chromium',
        '/usr/bin/google-chrome',
    ].find((path) => (0, node_fs_1.existsSync)(path));
    const browser = await test_1.chromium.launch({
        ...(installed ? { executablePath: installed } : {}),
    });
    try {
        const context = await browser.newContext();
        await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: origin },
        ]);
        const page = await context.newPage();
        const o = (0, owner_clicks_js_1.ownerClicks)(page, origin, origin);
        const record = (type, recordId) => o.visit(`${origin}/?${new URLSearchParams({
            surface: (0, workflow_flow_pages_js_1.pageOf)(type),
            record: recordId,
            [`northstar.app:parameter.custom_${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
        }).toString()}`);
        const part = (title) => page.locator('[data-record-part]', {
            has: page.locator('h2', { hasText: title }),
        });
        const live = async () => {
            const read = await o.text();
            strict_1.default.doesNotMatch(read, /That did not work/u, read);
            await o.press('Approve', LONG);
            await o.press('Activate now', LONG);
            return read;
        };
        await t.test('the owner puts it on the page of a zibbet by clicking', async () => {
            await page.goto(`${origin}/?customize`);
            const choose = page.locator('#customize-layout-page');
            await choose.evaluate((element) => {
                for (let up = element; up; up = up.parentElement)
                    if (up instanceof HTMLDetailsElement)
                        up.open = true;
            });
            await choose.selectOption(`${(0, workflow_flow_pages_js_1.pageOf)('zibbet')}/detail`);
            await page.getByRole('button', { name: 'Choose page' }).click();
            await page.waitForLoadState('load');
            const known = page.locator('[data-part-add] details', {
                has: page.locator('summary', { hasText: 'Proposed by a workflow' }),
            });
            await known.locator('summary').first().click();
            await known.locator('input[name="label"]').fill('Waits for you');
            await known
                .getByRole('button', { name: 'Add to this page' })
                .click({ timeout: LONG });
            await page.waitForLoadState('load');
            strict_1.default.match(await live(), /Waits for you/u);
            await page.goto(`${origin}/?customize`);
            const act = page.locator('select[name="popup"]');
            await act.evaluate((element) => {
                for (let up = element; up; up = up.parentElement)
                    if (up instanceof HTMLDetailsElement)
                        up.open = true;
            });
            const [offered] = await act
                .locator('option', { hasText: /^Zibbet\b.*Say yes/u })
                .evaluateAll((all) => all.map((one) => one.value));
            strict_1.default.ok(offered, (await act.innerText()).slice(0, 2_000));
            await act.selectOption(offered);
            await page.getByRole('button', { name: 'Choose fields' }).click();
            await page.waitForLoadState('load');
            await page.locator('input[name="label"]').fill('Do it');
            await page
                .getByRole('button', { name: 'Draft button' })
                .click({ timeout: LONG });
            await page.waitForLoadState('load');
            strict_1.default.match(await live(), /The button gives nobody a right\. For each row it asks the right of what that row names/u);
        });
        await t.test('the outing gets both parts and its button the same way', async () => {
            for (const change of (0, workflow_flow_pages_js_1.flowPage)(saved, 'outing', ['open', 'runs'], {
                sayNo: 'Do not',
            }))
                await desk.publish(change);
        });
        await t.test('260 hours: the shop does the move and declines the levy', async () => {
            const { outing, zibbet } = await at.back('Clicked', '260');
            await record('zibbet', zibbet);
            const waits = part('Waits for you');
            strict_1.default.match(await waits.innerText(), /Needs service/u);
            strict_1.default.ok((await waits.innerText()).includes(workflow_flow_levy_js_1.SAYS));
            await waits.getByRole('button', { name: 'Do it' }).click();
            await page.waitForLoadState('load');
            const review = await o.text();
            strict_1.default.match(review, /Ready\s+In service/u);
            strict_1.default.match(review, /Prepared by the workflow/u);
            await o.press('Do it', LONG);
            strict_1.default.match(await o.text(), /Done: Needs service\. The workflow goes on\./u);
            await record('zibbet', zibbet);
            strict_1.default.equal(await part('Waits for you').count(), 0);
            await record('outing', outing);
            const levy = part('Waits for you');
            strict_1.default.match(await levy.innerText(), /Raise levy/u);
            await part('Waits for you')
                .getByRole('button', { name: 'Do not' })
                .click();
            await page.waitForLoadState('load');
            await page.locator('[name="ask:reason"]').fill('Goodwill.');
            await o.press('Review', LONG);
            strict_1.default.match(await o.text(), /Your reason: Goodwill\./u);
            await o.press('Do not', LONG);
            await desk.work();
            strict_1.default.equal(await at.moves(zibbet), 1);
            strict_1.default.equal(await at.levies(outing), 0);
            await record('outing', outing);
            strict_1.default.equal(await part('Waits for you').count(), 0);
            const story = (await part('What our workflows did').innerText()).replace(/\s+/gu, ' ');
            strict_1.default.match(story, /It proposed “Needs service” on Zibbet\..* Done/u);
            strict_1.default.match(story, /It proposed “Raise levy” on Outing\..* Reason: Goodwill\..* Declined/u);
        });
        await t.test('the owner takes the workflow off again by clicking', async () => {
            await o.visit(`${origin}/?customize`);
            await o.press('Take it off', LONG);
            strict_1.default.match(await live(), /Takes off the workflow levy-over-250\. Nothing starts it any more\./u);
            const { outing, zibbet } = await at.back('After it', '260');
            strict_1.default.equal((await desk.runs(outing)).length, 0);
            // The pages stand; what the workflow filled is simply not there.
            await record('zibbet', zibbet);
            strict_1.default.equal(await part('Waits for you').count(), 0);
        });
        strict_1.default.deepEqual(o.problems(), []);
    }
    finally {
        await browser.close();
    }
}
