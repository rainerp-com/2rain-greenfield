"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-622 (estimate 230 s)
/**
 * MADE-UNIT-1, clicked in a real browser: an owner says on Customize that a
 * finished piece becomes a record of its own; a person reads it before the
 * yes, puts the piece into stock, and reads why the undo waits for a repair.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const made_unit_world_js_1 = require("../helpers/made-unit-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('MADE-UNIT-1 clicks: the choice, the finish and its undo', { timeout: 1_500_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-unit-clicks', async ({ connection, pool }) => {
        const w = await (0, made_unit_world_js_1.unitsSteps)(await (0, finish_world_js_1.finishSteps)(await (0, part_for_record_world_js_1.partForRecordService)((0, made_unit_world_js_1.unitsBase)(), undefined, 'made-unit-clicks', connection, pool), pool), pool);
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
            ]);
            const page = await context.newPage();
            // A press waits for its answer, and "Approve" has taken over 240 s on
            // GitHub's machine (starter-complete-clicks.ts). Not a promise of speed.
            page.setDefaultTimeout(480_000);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const press = async (name) => {
                // A command kept behind the page's menu: open the menu first.
                for (const menu of await page
                    .locator('details.composition-record-actions:not([open]) > summary')
                    .all())
                    await menu.click();
                await page
                    .locator('main button, main a')
                    // The words on it; a screen reader may announce more.
                    .filter({
                    visible: true,
                    hasText: new RegExp(`^\\s*${name}\\s*$`, 'u'),
                })
                    .first()
                    .click()
                    .catch(async () => strict_1.default.fail(`no ${name}: ${(await said()).slice(0, 1500)}`));
                await page.waitForLoadState('load', { timeout: 180_000 });
                return said();
            };
            // Customize: number, item and place are chosen already.
            await page.goto(`${w.origin}/?customize`);
            const form = page
                .locator('form', {
                has: page.getByText('Put into stock on Finished goods also opens Equipment', { exact: true }),
            })
                .last();
            await form.evaluate((node) => {
                for (let at = node.parentElement; at; at = at.parentElement)
                    if (at instanceof HTMLDetailsElement)
                        at.open = true;
            });
            const fills = Object.entries(made_unit_world_js_1.COPIES).map(([to, from]) => [form.locator(`select[name="copy:${to}"]`), from]);
            for (const [select, from] of fills.slice(0, 3))
                strict_1.default.equal(await select.inputValue(), from);
            for (const [select, from] of fills.slice(3))
                await select.selectOption(from);
            await form
                .getByRole('button', { name: 'Review opening a record' })
                .click();
            await page.waitForLoadState('load', { timeout: 180_000 });
            strict_1.default.match(await said(), /also makes one Equipment record of the finished piece, linked to it/u);
            await press('Approve');
            await press('Activate now');
            const cart = await w.byUnit('CART');
            const order = await w.job('Order', cart, '1');
            const finish = await w.piece(order, cart, 'SN-1');
            const open = (type, id) => page.goto(`${w.origin}/?surface=${encodeURIComponent(`${part_for_record_designs_js_1.ns}surface.${type}_detail`)}&record=${id}&${encodeURIComponent(`${part_for_record_designs_js_1.ns}parameter.${type}_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`);
            await open(finish_world_js_1.FINISHED, finish);
            strict_1.default.match(await press('Put into stock'), /The same confirmation makes one Equipment record of this piece, with its number\./u);
            await press('Confirm Put into stock');
            strict_1.default.deepEqual(await w.names(), ['SN-1']);
            const [unit] = await w.units();
            const { recordId: repair } = await w.world.create(made_unit_world_js_1.REPAIR, { name: 'R-1' }, { unit: unit.id });
            const undo = await w.undone(finish, '1');
            await open(finish_world_js_1.UNDONE, undo);
            strict_1.default.match(await press('Take out of stock again'), /Equipment “SN-1” was made of this piece, and Repair “R-1” still names it\. Archive that one first; if it has to stay, the piece stays in stock too\. Nothing was changed\./u);
            strict_1.default.deepEqual(await w.names(), ['SN-1']);
            await w.archive(made_unit_world_js_1.REPAIR, repair);
            await open(finish_world_js_1.UNDONE, undo);
            strict_1.default.match(await press('Take out of stock again'), /Equipment “SN-1” was made of this piece and is archived with it\./u);
            await press('Confirm Take out of stock again');
            strict_1.default.deepEqual(await w.names(), []);
            strict_1.default.deepEqual(await w.held(cart), ['0', '0.00']);
        }
        finally {
            await browser.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
