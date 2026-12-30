"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-687 (estimate 900 s)
/**
 * STARTER-2, by clicking: a company nothing is entered in takes the first four
 * rounds of the starter on the Customize page. Rounds five and six have files
 * of their own (starter-complete-fourth, starter-complete-last), and what the
 * finished company trades is in starter-complete-trading.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const starter_complete_clicks_js_1 = require("../helpers/starter-complete-clicks.js");
const starter_world_js_1 = require("../helpers/starter-world.js");
(0, node_test_1.default)('a blank company takes the first four rounds of the starter', async (t) => {
    await (0, starter_world_js_1.withStarterWorld)('starter-complete', async (world) => {
        const { app, pool } = world;
        const { o, page } = await world.person('manager');
        const opened = Date.now();
        await page.goto(`${app.baseUrl}/?customize`);
        strict_1.default.equal(await (0, starter_complete_clicks_js_1.starterForm)(page).locator('input[name="step:hold-stock"]').count(), 0, 'a step is offered before the records it names');
        const { rounds, words } = await (0, starter_complete_clicks_js_1.roundsByClicking)(page, app.baseUrl, pool, 4);
        t.diagnostic(`from opening the starter to the fourth round live: ${String(Math.round((Date.now() - opened) / 1000))} s; ${JSON.stringify(rounds)}`);
        strict_1.default.deepEqual(rounds.map((round) => [...round.steps]), [
            ['purchase-orders'],
            ['goods-receipts', 'buying-list'],
            ['supplier-bills', 'sales-orders', 'goods-back'],
            [
                'supplier-payments',
                'customer-payments',
                'hold-stock',
                'list-price',
                'approve-changes',
                'over-limit',
                'billed-and-open',
                'customer-returns',
                'credit-notes',
                'supplier-credits',
                'papers',
                // SOURCES-MORE-1: "Issued papers", in place of the old filter, and
                // two numbers in place of "Recent documents" and "Due this week".
                'sent-papers',
                'this-week',
                'today',
            ],
        ]);
        const steps = Object.values(await (0, starter_complete_clicks_js_1.shownSteps)(page));
        strict_1.default.equal(steps.length, 24);
        strict_1.default.equal(steps.filter((state) => state === 'live').length, 20);
        // Every step was read in words before the one approval that carried it.
        for (const said of [
            /holds what is there for its lines, the oldest first/u,
            /starts as the item’s own price in Canadian dollars/u,
            /goes back to a draft, and only after somebody who may approve it says yes/u,
        ])
            strict_1.default.ok(words.some((review) => said.test(review)), String(said));
        strict_1.default.equal(await (0, starter_complete_clicks_js_1.patchCount)(pool), '4');
        o.assertClean('after four rounds of the starter');
    });
});
