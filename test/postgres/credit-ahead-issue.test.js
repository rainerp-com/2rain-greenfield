"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-555 (estimate 244 s)
/**
 * CREDIT-AHEAD-1, the reader's question first: when an invoice for time billed
 * ahead can be issued, and so when there is anything to credit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
(0, node_test_1.default)('an invoice for time billed ahead is issued only once that time has passed', { timeout: 900_000 }, async () => {
    await (0, credit_ahead_world_js_1.withAheadHires)('credit-ahead-issue', credit_ahead_world_js_1.AHEAD, async ({ hires: { hire }, books }) => {
        const on = await hire(credit_ahead_world_js_1.AHEAD, credit_ahead_world_js_1.AGREED, 90);
        await on.out(null);
        await on.elapsed(rate_hires_js_1.HOUR);
        await on.generate();
        const lines = await on.lines();
        strict_1.default.deepEqual(lines.map((l) => l.cents).sort(), ['100000', '12000'], 'the first 28 days are not billed ahead');
        const issue = (day) => books.issueAll(lines[0].invoice, lines.map((l) => l.line), day, '1120');
        await strict_1.default.rejects(issue('2026-05-04'), /earned/iu);
        await strict_1.default.rejects(issue('2026-05-31'), /earned/iu);
        await on.elapsed(28 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
        await issue('2026-06-01');
    });
});
