"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-666 (estimate 110 s)
/**
 * ONE-SHOP-ROLE-1, the review's P1: a shop that was there long before is given its
 * manager on its own page, though bills name it, and he is replaced there. Every
 * step is the product's own page, over the wire; nothing is written past it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const engine_press_js_1 = require("../helpers/engine-press.js");
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const as_saved_js_1 = require("../helpers/as-saved.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const own_result_world_js_1 = require("../helpers/own-result-world.js");
const result_marks_world_js_1 = require("../helpers/result-marks-world.js");
const result_report_world_js_1 = require("../helpers/result-report-world.js");
/** The owner's third change: the manager may be changed later. */
const changeable = (authored) => (0, as_saved_js_1.asSaved)((0, own_result_world_js_1.withManagers)(authored), (0, link_later_change_js_1.mayChange)('custom_shop', ['manager']));
/** What a page says, without its script and its marks. */
const plain = (html) => html
    .replaceAll(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]*>/gu, ' ')
    .replaceAll(/\s+/gu, ' ');
(0, node_test_1.default)('a billed shop is given a manager on its page, and another one after him', { timeout: 900_000 }, async (t) => {
    await (0, result_marks_world_js_1.withResultMarks)('own-result-manager', 'lines', async (w) => {
        const r = await (0, result_report_world_js_1.reportOf)(w);
        const o = await (0, own_result_world_js_1.ownResults)(w);
        const owner = await w.company();
        await r.accountOf(owner, '1000', 'cash');
        await r.accountOf(owner, '6000', 'expense');
        // Bills are made out to contacts, and whoever runs a shop is one.
        const cara = await o.party('Cara Lind');
        // Made as ever, with nobody chosen, and billed since.
        const North = await w.shop(owner, 'North');
        const bill = await w.document('fee_note', owner, '2025-01-10', [{ amount: '5000' }], undefined, undefined, { [result_marks_world_js_1.BILL_SHOP]: North, [open_item_fixture_js_1.NOTE_ACCOUNT]: cara });
        await bill.issue('5000');
        await (await w.journal(owner, [
            ['6000', 'debit', '3200', { [result_marks_world_js_1.JOURNAL_LINE_SHOP]: North }],
            ['1000', 'credit', '3200'],
        ])).post();
        await o.give(owner);
        const server = (0, app_server_js_1.createSurfaceRuntimeServer)(w.app.entry, w.app, [
            { key: 'buyer', label: 'Ben' },
            { key: 'manager', label: 'Ana' },
        ]);
        await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
        const base = `http://127.0.0.1:${String(server.address().port)}`;
        const send = async (actor, path, form) => {
            const answer = await fetch(base + path, {
                headers: {
                    cookie: `northstar-demo-actor=${actor}`,
                    ...(form && { origin: base }),
                },
                ...(form && { method: 'POST', body: form }),
            });
            return { status: answer.status, html: await answer.text() };
        };
        const shopPage = `/?${new URLSearchParams({ surface: `${result_marks_world_js_1.NS}surface.custom_shop_detail`, record: North, [`${result_marks_world_js_1.NS}parameter.custom_shop_get_legal_entity_scope`]: owner }).toString()}`;
        /** Ana presses the button of the shop's own page, reads and says yes. */
        const putInCharge = async (person) => {
            const { asked, done } = await (0, engine_press_js_1.pressOnPage)((form) => send('manager', shopPage, new URLSearchParams(form)), (0, engine_press_js_1.placedButton)('changeLink', 'custom_shop', 'detail'), { link: `${result_marks_world_js_1.NS}relation.custom_shop_manager`, to: person });
            strict_1.default.match(asked.html, /data-step-review/u, `the page does not let her: ${plain(asked.html)}`);
            strict_1.default.match(done.html, /data-step-done/u, plain(done.html));
        };
        const mine = async () => (0, own_result_world_js_1.words)((await send('buyer', `/?myResult&company=${owner}&kind=shop&from=${result_report_world_js_1.PERIOD.from}&through=${result_report_world_js_1.PERIOD.asOf}`)).html);
        try {
            await t.test('with nobody in charge Ben reads that no shop names him', async () => {
                strict_1.default.match(await mine(), /No shop in use names you/u);
            });
            await t.test('Ana puts him in charge of North, bills or not: he reads 1,800.00', async () => {
                await putInCharge(o.person);
                strict_1.default.match(await mine(), /My result: North [\s\S]*Total income \| 5,000\.00[\s\S]*Total costs \| 3,200\.00[\s\S]*Result \| 1,800\.00/u);
            });
            await t.test('Cara after him: his next press shows no figure', async () => {
                await putInCharge(cara);
                const said = await mine();
                strict_1.default.match(said, /No shop in use names you/u);
                strict_1.default.doesNotMatch(said, /\d\.\d\d|North/u);
            });
        }
        finally {
            server.closeAllConnections();
            await new Promise((closed) => server.close(closed));
        }
    }, false, undefined, changeable, own_result_world_js_1.PARTY);
});
