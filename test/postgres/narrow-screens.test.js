"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-544 (estimate 248 s)
/**
 * NARROW-SCREENS-1: a person standing up does their work on a phone and on a
 * small tablet -- Today, the menu, lists, a new record with lines, receiving,
 * clocking in and out, taking parts, handing over, returning -- and at every
 * step nothing is cut off or covered, the page does not scroll sideways, every
 * target is 44px, and every field has a name, 16px text and its keyboard.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const measure_narrow_js_1 = require("../../apps/web/test/browser/measure-narrow.js");
const narrow_screens_walk_js_1 = require("../helpers/narrow-screens-walk.js");
const narrow_screens_world_js_1 = require("../helpers/narrow-screens-world.js");
(0, node_test_1.default)('the pages people use standing up work on a phone and a small tablet', { timeout: 400_000 }, async () => {
    await (0, narrow_screens_world_js_1.withNarrowScreensWorld)(measure_narrow_js_1.NARROW_DEVICES.length, async (w) => {
        const browser = await test_1.chromium.launch({ channel: 'chrome' });
        const findings = [];
        let steps = 0;
        try {
            for (const [walk, device] of measure_narrow_js_1.NARROW_DEVICES.entries()) {
                const context = await browser.newContext(device);
                await context.addCookies([
                    {
                        name: 'northstar-demo-actor',
                        value: 'manager',
                        url: w.baseUrl,
                    },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(30_000);
                const observe = (0, measure_narrow_js_1.narrowObserver)(page, findings);
                await (0, narrow_screens_walk_js_1.walkNarrowScreens)(page, w, walk, async (name) => {
                    steps += 1;
                    await observe(name);
                });
                await context.close();
            }
        }
        finally {
            await browser.close();
        }
        strict_1.default.deepEqual(findings, []);
        // The walk went to its end at both widths, not past an early return.
        strict_1.default.ok(steps >= 33 * measure_narrow_js_1.NARROW_DEVICES.length, `only ${String(steps)}`);
    });
});
