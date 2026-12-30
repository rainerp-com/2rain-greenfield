"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-23 (estimate 788 s)
/**
 * CREDIT-AHEAD-1 on PostgreSQL: the rule and its button rolled back, put back,
 * and made again another way while hires billed under it still stand. Each was
 * billed 1,000.00 and 120.00 ahead and came back after 10 days.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const INVOICE = 'custom_hire_invoice';
const REFUNDS = { ...credit_ahead_world_js_1.AHEAD, later: true };
const KEEPS = {
    ...REFUNDS,
    ahead: { keeps: true },
};
(0, node_test_1.default)('rolled back: a draft can still be issued and nothing is given back twice when the rule is put back', { timeout: 1_200_000 }, async () => {
    await (0, credit_ahead_world_js_1.withAheadHires)('credit-ahead-rollback', REFUNDS, async (w) => {
        const { hires } = w;
        const drafted = await w.late(REFUNDS, 10);
        await (await w.review(drafted)).confirm();
        const billed = await w.late(REFUNDS, 10);
        await hires.rollBack();
        // The older release has no such button and no such rule.
        const page = (0, rate_hires_js_1.words)(await drafted.get());
        strict_1.default.doesNotMatch(page, /not used/u);
        strict_1.default.equal((await w.seen(billed)).preparedId, undefined);
        await w.issueCredit(drafted);
        strict_1.default.equal(await w.balance(INVOICE, drafted.invoice), 784);
        // The same rule put back: only what was not given back yet.
        await hires.makeAgain([credit_ahead_world_js_1.BRINGS_INVOICE, REFUNDS]);
        strict_1.default.equal((await w.seen(drafted)).preparedId, undefined);
        strict_1.default.match(await drafted.generate(), /Nothing new to charge/u);
        await (await w.review(billed)).confirm();
        strict_1.default.deepEqual(await w.amounts(billed), [30_000, 3_600]);
    });
});
(0, node_test_1.default)('a hire billed under a rule that keeps the paid period gets nothing back under one that does not', { timeout: 1_200_000 }, async () => {
    await (0, credit_ahead_world_js_1.withAheadHires)('credit-ahead-changed', KEEPS, async (w) => {
        const { hires } = w;
        const on = await w.late(KEEPS, 10);
        strict_1.default.match(await on.generate(), /Nothing new to charge/u);
        await hires.remake([credit_ahead_world_js_1.BRINGS_INVOICE, REFUNDS]);
        await w.publish('b');
        const { shown, preparedId } = await w.seen(on);
        strict_1.default.equal(preparedId, undefined);
        strict_1.default.deepEqual(await w.amounts(on), []);
        strict_1.default.match(shown + (0, rate_hires_js_1.words)(await on.get()), /first billed at prices published for this rate plan before its terms changed/u);
        strict_1.default.equal(await w.balance(INVOICE, on.invoice), 1120);
    });
});
