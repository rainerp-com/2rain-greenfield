"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-AT-CAP-1 beside RATE-START-1's review round 1 (2026-12-22): a corrected
 * hand-over opens the stretch at another moment, and its price was chosen
 * anew. A bill made early rests on that price being fixed. RATE-START-1 keeps
 * the billed prices (`pricedAt`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_start_js_1 = require("../helpers/rate-start.js");
(0, node_test_1.default)('a hand-over corrected after the early bill, a dearer price published in between: nothing is billed twice', () => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T10:00');
    const hire = {
        prices: { hour: 25, day: 100, week: 400, fourWeek: 1000 },
        agreed,
        out: agreed,
        back: Infinity,
        schedule: 'days28Reached',
    };
    const early = (0, rate_start_js_1.review)(hire, agreed + 20 * rate_start_js_1.DAY);
    strict_1.default.ok(early.status === 'due');
    const line = early.quote.lines[0];
    strict_1.default.equal(line.differenceCents, '100000');
    const prior = {
        cents: BigInt(line.differenceCents),
        occurrence: line.occurrence,
        periodStart: early.cycle.end,
        pins: early.quote.terms,
        pricedAt: early.quote.pricedAt,
    };
    const dearer = { hour: 50, day: 200, week: 800, fourWeek: 2000 };
    for (const from of [agreed - 30 * rate_start_js_1.DAY, agreed + rate_start_js_1.DAY])
        for (const later of [10 * 60_000, 2 * rate_start_js_1.DAY])
            for (const asOf of [21 * rate_start_js_1.DAY, 28 * rate_start_js_1.DAY]) {
                const again = (0, rate_start_js_1.review)({
                    ...hire,
                    out: agreed + later,
                    repriced: { at: from, prices: dearer },
                }, agreed + asOf, prior);
                strict_1.default.equal(again.status === 'due' ? again.quote.lines[0].differenceCents : '0', '0', 'the corrected hire is priced anew and billed again');
            }
});
