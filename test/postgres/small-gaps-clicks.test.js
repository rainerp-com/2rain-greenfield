"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-608 (estimate 400 s)
/**
 * SMALL-GAPS-275 by clicking, in a real browser: an owner names the stages that
 * are ready to bill, gives a rental its contract number when it is agreed, lets
 * it be only for the customer of its contract, and only while that one is active. Each preview says
 * what was chosen; live, the list, the number and the refusal are there.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const happened_world_js_1 = require("../helpers/happened-world.js");
const links_agree_fixture_js_1 = require("../helpers/links-agree-fixture.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const ready_lines_fixture_js_1 = require("../helpers/ready-lines-fixture.js");
const ready_list_js_1 = require("../helpers/ready-list.js");
(0, node_test_1.default)('an owner sets the four up by clicking', { timeout: 900_000 }, () => (0, proof2_repair_world_js_1.withRepairWorld)('small-gaps-clicks', [...ready_lines_fixture_js_1.TRADES, links_agree_fixture_js_1.HIRE], async (w) => {
    const birch = await w.party('Birch Dairy');
    const oak = await w.party('Oak Farm');
    const { o, page, close } = await (0, happened_world_js_1.clicksOn)(w.app.baseUrl);
    page.setDefaultTimeout(240_000);
    /** One form of Customize, filled in, previewed and put live. */
    const ship = async (legend, holds, fill, button, says, on) => {
        await o.visit(`${w.app.baseUrl}/?customize`);
        if (on) {
            const offer = page
                .locator('form')
                .filter({ has: page.locator(`input[value="${on.kind}"]`) });
            await offer.evaluate((element) => {
                for (let at = element; at; at = at.parentElement)
                    if (at instanceof HTMLDetailsElement)
                        at.open = true;
            });
            await offer.locator('select').selectOption({ label: on.type });
            await Promise.all([
                page.waitForEvent('load'),
                offer.getByRole('button', { name: 'Continue' }).click(),
            ]);
        }
        const form = page
            .locator('form')
            .filter({ has: page.locator('legend').filter({ hasText: legend }) })
            .filter({ has: page.locator(holds) });
        strict_1.default.equal(await form.count(), 1, legend);
        await form.evaluate((element) => {
            for (let at = element; at; at = at.parentElement)
                if (at instanceof HTMLDetailsElement)
                    at.open = true;
        });
        await fill(form);
        await Promise.all([
            page.waitForEvent('load'),
            form.getByRole('button', { name: button }).click(),
        ]);
        strict_1.default.match(await o.text(), says);
        await o.press('Approve', 240_000);
        const approved = await o.text();
        strict_1.default.match(approved, /Activate now/u, approved.slice(0, 900));
        await o.press('Activate now', 300_000);
    };
    const tick = (form, label) => form
        .locator('label')
        .filter({ hasText: label })
        .locator('input[type="checkbox"]')
        .check();
    try {
        await ship('Ready to bill: Orders', 'input[name="readyButton"]', (form) => tick(form, /^\s*Done\s*$/u), /^Preview change$/u, /every Orders record that is “Done” and of which “Bill the work” has not billed everything/u);
        await ship('Rentals: the Customer (Party) of its Contract (Contracts) is its own Customer', 'input[name="compare"]', async (form) => {
            await form
                .locator('select[name="operationId"]')
                .selectOption({ label: 'Agree (to Agreed)' });
            await tick(form, /Also refuse to save a Rentals/u);
        }, /^Add rule on an action$/u, /Customer.*Contract/u);
        await ship('Give it when one of these actions is made', 'input[name="prefix"]', async (form) => {
            await form.locator('input[name="prefix"]').fill('C');
            await form.locator('input[name="start"]').fill('0101');
            // A text it has already: this world's own clock table takes no
            // change of the stored tables.
            await form
                .locator('select[name="numberField"]')
                .selectOption({ label: 'Notes' });
            await tick(form, /^\s*Agree\s*$/u);
        }, /./u, /Notes.*Agree/u, { kind: 'declareNumbering', type: 'Rentals' });
        await ship('Rentals: its Customer (Party) is still active', 'input[name="activeLink"]', async (form) => {
            await form
                .locator('select[name="operationId"]')
                .selectOption({ label: 'Agree (to Agreed)' });
            for (const [field, answer] of [
                ['kind', 'Customer'],
                ['status', 'Active'],
            ])
                await form
                    .locator(`select[name="line:${proof_names_js_1.N}field.party_role_${field}"]`)
                    .selectOption({ label: answer });
        }, /^Add rule on an action$/u, /Customer.*Active/u);
        // The list itself, by one press.
        await o.visit(`${w.app.baseUrl}/?customize`);
        const picker = page.locator('[data-customize-form="saveListView"]');
        await picker.evaluate((element) => {
            for (let at = element; at; at = at.parentElement)
                if (at instanceof HTMLDetailsElement)
                    at.open = true;
        });
        await picker
            .locator('select')
            .selectOption({ label: 'New list: Ready to bill' });
        await Promise.all([
            page.waitForEvent('load'),
            picker.getByRole('button', { name: 'Set up view' }).click(),
        ]);
        await o.press('Draft “Ready to bill”', 240_000);
        strict_1.default.match(await o.text(), /A new list, "Ready to bill", in the menu/u);
        await o.press('Approve', 240_000);
        await o.press('Activate now', 300_000);
        const order = await w.create(ready_lines_fixture_js_1.ORDER, { name: 'Job Click', currency: 'CAD' }, { customer: birch });
        await w.create(`${ready_lines_fixture_js_1.ORDER}_lines`, { line_number: '1', what: 'Work', agreed: '1250' }, { parent: order });
        await w.move(ready_lines_fixture_js_1.ORDER, order, 'start');
        await w.move(ready_lines_fixture_js_1.ORDER, order, 'finish');
        await o.visit(`${w.app.baseUrl}/?${new URLSearchParams({
            surface: ready_list_js_1.READY_LIST,
            [`${proof_names_js_1.N}parameter.${ready_lines_fixture_js_1.ORDER}_list_legal_entity_scope`]: w.company,
        }).toString()}`);
        strict_1.default.match(await o.text(), /Job Click Birch Dairy \(C-1\) 1,250\.00 CAD/u);
        await page
            .getByRole('link', { name: 'Open Ready to bill Job Click' })
            .click();
        await page.waitForLoadState('load');
        strict_1.default.equal(await o.heading(), 'Job Click');
        const contract = await w.create(links_agree_fixture_js_1.CONTRACT, { name: 'Yearly' }, { customer: birch });
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.create(links_agree_fixture_js_1.RENTAL, { name: 'Pump' }, { customer: oak, contract })), /Nothing was saved\./u);
        const rental = await w.create(links_agree_fixture_js_1.RENTAL, { name: 'Pump' }, { customer: birch, contract });
        strict_1.default.match(await (0, proof2_repair_world_js_1.said)(w.move(links_agree_fixture_js_1.RENTAL, rental, 'agree')), /Customer Birch Dairy has no Party role/u);
        await w.create('party_role', { kind: `${proof_names_js_1.N}option.customer`, status: `${proof_names_js_1.N}option.active` }, { party: birch });
        await w.move(links_agree_fixture_js_1.RENTAL, rental, 'agree');
        strict_1.default.equal(await w.value(links_agree_fixture_js_1.RENTAL, rental, 'notes'), 'C-0101');
    }
    finally {
        await close();
    }
}));
