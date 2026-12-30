"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-642 (estimate 300 s)
/**
 * LINES-FOLLOW-1 in Chromium. An owner ticks in Customize what happens when a
 * line is changed later, reads it and puts it live. A person then lowers a line
 * that holds 6 hoses to 4, puts 2 of 5 back with one yes, adds a line in words
 * alone and chooses its item on the same line. Figures by hand: 6 came in, so
 * held, free and out are 6 together after every step.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const lines_follow_designs_js_1 = require("../helpers/lines-follow-designs.js");
const lines_follow_world_js_1 = require("../helpers/lines-follow-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
(0, node_test_1.default)('LINES-FOLLOW-1: by clicking: the choice, a line lowered, parts put back with it, and an item chosen later', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('lines-follow-clicks', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)((0, lines_follow_designs_js_1.withoutFollowing)(), undefined, 'lines-follow-clicks', connection, pool);
        let browser;
        try {
            const installed = [
                test_1.chromium.executablePath(),
                '/opt/pw-browsers/chromium',
                '/usr/bin/google-chrome',
            ].find((path) => (0, node_fs_1.existsSync)(path));
            browser = await test_1.chromium.launch({
                ...(installed ? { executablePath: installed } : {}),
            });
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
            ]);
            const page = await context.newPage();
            const o = (0, owner_clicks_js_1.ownerClicks)(page, w.origin, w.origin);
            const { shelve, shelf, of } = (0, lines_follow_world_js_1.followingSteps)(w, pool);
            const r = of(part_for_record_designs_js_1.JOB);
            const visit = (recordId) => o.visit(`${w.origin}/?${new URLSearchParams({
                surface: `${part_for_record_designs_js_1.ns}surface.${part_for_record_designs_js_1.JOB}_detail`,
                record: recordId,
                [`${part_for_record_designs_js_1.ns}parameter.${part_for_record_designs_js_1.JOB}_get_legal_entity_scope`]: w.scope[2],
            }).toString()}`);
            const edit = async (recordId) => {
                await visit(recordId);
                await o.press('Edit');
            };
            // The owner's four ticks, read back before the approval.
            await page.goto(`${w.origin}/?customize`);
            const form = page.locator('form[data-customize-form="editLineStock"]', {
                has: page.locator('legend', {
                    hasText: /^How Jobs holds stock/u,
                }),
            });
            await form.evaluate((element) => {
                for (let up = element; up; up = up.parentElement)
                    if (up instanceof HTMLDetailsElement)
                        up.open = true;
            });
            for (const name of [
                'follow:held',
                'follow:putBack',
                'follow:help',
                'item_later',
            ])
                await form
                    .locator(`input[type="checkbox"][name="${name}"]`)
                    .check();
            await form
                .getByRole('button', { name: 'Review how stock is held' })
                .click({ timeout: 180_000 });
            await page.waitForLoadState('load');
            const read = await o.text();
            strict_1.default.match(read, /The hold follows in the same save/u);
            strict_1.default.match(read, /One yes puts it back in stock/u);
            strict_1.default.match(read, /Never the stock of another record/u);
            strict_1.default.match(read, /written in words alone/u);
            await o.press('Approve', 180_000);
            await o.press('Activate now', 180_000);
            // 6 held, lowered to 4: 2 free, and the job stays open.
            const hose = await w.item('HOSE');
            await shelve(hose, '6');
            const job = await r.open('Job 14', [[hose, '6']]);
            const line = job.lines[0];
            await edit(job.recordId);
            await o.fill('Line 1 needed', '4');
            await o.press('Save draft');
            strict_1.default.deepEqual(await shelf(hose), { here: 6, held: 4, free: 2 });
            await edit(job.recordId);
            await o.fill('Line 1 needed', '7');
            await o.press('Save draft');
            await visit(job.recordId);
            strict_1.default.match(await o.text(), /Line 1 · Sample HOSE: it still needs 7 EA, and 6 EA is held for this record\. Nobody keeps the other 1 EA for this record\./u);
            // 5 out, 3 wanted: asked on the same page, left once, then answered.
            await r.need(line, '5');
            await r.take(job.recordId);
            strict_1.default.deepEqual(await shelf(hose), { here: 1, held: 0, free: 1 });
            await edit(job.recordId);
            await o.fill('Line 1 needed', '3');
            await o.press('Save draft');
            strict_1.default.match(await o.text(), /Put 2 EA back on .+\? Not saved yet\. Line 1 · .*HOSE.*: 5 EA were taken from stock, and the line then asks for 3 EA\./u);
            await o.press('Do not put anything back');
            strict_1.default.match(await o.text(), /Nothing was put back and nothing was saved\. The lines are as you typed them\./u);
            strict_1.default.equal(await r.needs(line), 5);
            strict_1.default.deepEqual(await shelf(hose), { here: 1, held: 0, free: 1 });
            await o.press('Save draft');
            await o.press('Put back and save');
            strict_1.default.equal(await r.needs(line), 3);
            strict_1.default.deepEqual(await shelf(hose), { here: 3, held: 0, free: 3 });
            // A part nobody can name yet.
            const seal = await w.item('SEAL-40');
            await shelve(seal, '3');
            await edit(job.recordId);
            await o.press('Add line');
            await o.fill('Line 2 description', 'seal, about 40 mm');
            await o.fill('Line 2 needed', '1');
            await o.press('Save draft');
            await visit(job.recordId);
            strict_1.default.match(await o.text(), /1 line has no item yet Line 2 'seal, about 40 mm': choose its item first\. Until then nothing is held or taken for it, and no bill takes it\./u);
            strict_1.default.deepEqual(await shelf(seal), { here: 3, held: 0, free: 3 });
            await edit(job.recordId);
            await o.choose('Line 2 product', 'SEAL', 'Sample SEAL-40');
            await o.press('Save draft');
            strict_1.default.match(await o.text(), /Line 2 product: .*SEAL-40.*what is free of it is held for the line at once/u, 'nobody is asked before the item is chosen');
            strict_1.default.deepEqual(await shelf(seal), { here: 3, held: 0, free: 3 });
            await o.press('Confirm and save');
            strict_1.default.deepEqual(await shelf(seal), { here: 3, held: 1, free: 2 }, await o.text());
            await visit(job.recordId);
            strict_1.default.doesNotMatch(await o.text(), /no item yet/u);
            strict_1.default.deepEqual(o.problems(), []);
        }
        finally {
            await browser?.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
