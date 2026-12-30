"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-731 (estimate 950 s)
/**
 * STARTER-2, by clicking: the fifth round, on a company where the first four
 * are live already (published as its own changes).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const starter_complete_clicks_js_1 = require("../helpers/starter-complete-clicks.js");
const starter_published_js_1 = require("../helpers/starter-published.js");
const starter_world_js_1 = require("../helpers/starter-world.js");
(0, node_test_1.default)('the starter goes on with its fifth round where four are live', async (t) => {
    await (0, starter_world_js_1.withStarterWorld)('starter-fourth', async (world) => {
        const before = await (0, starter_published_js_1.publishRounds)(world, [[0, 1], [2], [3]]);
        strict_1.default.equal(before.length, 20);
        const { o, page } = await world.person('manager');
        const { rounds } = await (0, starter_complete_clicks_js_1.roundsByClicking)(page, world.app.baseUrl, world.pool, 1);
        t.diagnostic(JSON.stringify(rounds));
        strict_1.default.deepEqual(rounds.map((round) => [...round.steps]), [
            // SOURCES-MORE-1: "Approvals", in place of a hand-made page.
            ['return-credit', 'customer-refunds', 'approvals-list'],
        ]);
        const steps = await (0, starter_complete_clicks_js_1.shownSteps)(page);
        strict_1.default.deepEqual(Object.keys(steps).filter((step) => steps[step] !== 'live'), ['credit-limit']);
        strict_1.default.equal(steps['credit-limit'], 'open');
        o.assertClean('after the fifth round of the starter');
    });
});
