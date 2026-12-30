"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-732 (estimate 1000 s)
/**
 * STARTER-2, by clicking: the last round, on a company where the first five
 * are live already (published as its own changes); then nothing is left.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const starter_complete_clicks_js_1 = require("../helpers/starter-complete-clicks.js");
const starter_published_js_1 = require("../helpers/starter-published.js");
const starter_world_js_1 = require("../helpers/starter-world.js");
(0, node_test_1.default)('the last round of the starter leaves every step live', async (t) => {
    await (0, starter_world_js_1.withStarterWorld)('starter-last', async (world) => {
        const before = await (0, starter_published_js_1.publishRounds)(world, [
            [0, 1, 2],
            [3, 4],
        ]);
        strict_1.default.equal(before.length, 23);
        const { o, page } = await world.person('manager');
        const { rounds, words } = await (0, starter_complete_clicks_js_1.roundsByClicking)(page, world.app.baseUrl, world.pool);
        t.diagnostic(JSON.stringify(rounds));
        strict_1.default.deepEqual(rounds.map((round) => [...round.steps]), [['credit-limit']]);
        strict_1.default.match(words[0], /is refused when the customer’s unpaid invoices/u);
        const steps = await (0, starter_complete_clicks_js_1.shownSteps)(page);
        strict_1.default.equal(Object.keys(steps).length, 24);
        strict_1.default.deepEqual([...new Set(Object.values(steps))], ['live']);
        strict_1.default.match(await (0, starter_complete_clicks_js_1.said)(page), /Every step is live\./u);
        o.assertClean('after the last round of the starter');
    });
});
