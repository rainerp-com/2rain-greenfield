"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILLING-FOLLOWUPS-1 round 2: every order of up to five steps a person can
 * take on one record (bill, draft, change the rule, roll the change back,
 * retire the rule, void, edit the record, change its quantity) over two finished weeks, with the
 * calculation and the checks Generate runs, on stored charges in memory.
 *
 * The answer it is held to is worked out here, day by day, and never reads the
 * days the engine stored: after every step no day is charged at two prices
 * that replaced each other, nor twice by one rule; and pressing until nothing
 * is due leaves no finished day unbilled unless the press was refused by name.
 * A failure prints the order of steps.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const billing_orders_world_js_1 = require("../helpers/billing-orders-world.js");
(0, node_test_1.default)('every order of five steps: a price that replaced another never bills a day the other billed, and no day is lost', (t) => {
    const taken = (0, billing_orders_world_js_1.steps)(([now]) => [now === 'daily' ? 'weekly' : 'daily']);
    const starts = ['daily', 'weekly'].flatMap((id) => {
        const fresh = { ...billing_orders_world_js_1.FRESH, rules: [[id]] };
        return [
            [`${id} rule`, fresh],
            [`${id} rule, two weeks billed`, (0, billing_orders_world_js_1.once)(fresh, taken.bill, 2)],
        ];
    });
    const oneprice = (w) => {
        const [daily, weekly] = [(0, billing_orders_world_js_1.charged)(w, 'daily'), (0, billing_orders_world_js_1.charged)(w, 'weekly')];
        for (let d = 0; d < billing_orders_world_js_1.DAYS; d += 1)
            strict_1.default.ok(daily[d] === 0n || weekly[d] === 0n, `day ${String(d)} is charged by the day and by the week`);
    };
    const walked = (0, billing_orders_world_js_1.everyOrder)(starts, taken, (w) => {
        oneprice(w);
        (0, billing_orders_world_js_1.noDayTwiceAndNoneLost)(w);
        if (!(0, billing_orders_world_js_1.bound)(w).length)
            return;
        // Every refusal over old charges has a way out from where the record is.
        let now = w;
        for (let tries = 0; tries < 6; tries += 1) {
            const settled = (0, billing_orders_world_js_1.settle)(now);
            if (settled.kind === 'done') {
                oneprice(settled.world);
                return;
            }
            if (settled.why !== 'billing.coverageUnknown')
                return;
            const stale = settled.charges.find((line) => !line.issued && !(0, billing_charge_set_js_1.sameFence)(line.fence, (0, billing_orders_world_js_1.fenceOf)(now)));
            now = stale
                ? { ...now, rules: [...now.rules, [stale.planId]] }
                : (0, billing_orders_world_js_1.mark)(now, new Set(settled.charges.map((l) => l.documentId)), {
                    issued: true,
                    released: true,
                });
        }
        strict_1.default.fail('the ways out a refusal offers must lead out');
    });
    t.diagnostic(`${String(walked.orders)} orders, ${String(walked.worlds)} different records`);
    strict_1.default.ok(walked.worlds > 500, 'the walk must reach many records');
});
(0, node_test_1.default)('every order of five steps: a weekly fee beside time, bound, rolled back or retired, never stops the time and is never charged twice', (t) => {
    const taken = (0, billing_orders_world_js_1.steps)((now) => now.length === 2 ? ['daily'] : ['daily', 'weekly']);
    const fresh = { ...billing_orders_world_js_1.FRESH, rules: [['daily']] };
    const both = { ...billing_orders_world_js_1.FRESH, rules: [['daily'], ['daily', 'weekly']] };
    const walked = (0, billing_orders_world_js_1.everyOrder)([
        ['time', fresh],
        ['time and a weekly fee', both],
        ['time and a weekly fee, two weeks billed', (0, billing_orders_world_js_1.once)(both, taken.bill, 2)],
    ], taken, (w) => {
        (0, billing_orders_world_js_1.noDayTwiceAndNoneLost)(w);
        if (!(0, billing_orders_world_js_1.bound)(w).length)
            return;
        const settled = (0, billing_orders_world_js_1.settle)(w);
        strict_1.default.ok(settled.kind === 'done' || settled.why === 'billing.negativeDifference', `time beside a fee must go on: ${settled.kind === 'refused' ? settled.why : ''}`);
    });
    t.diagnostic(`${String(walked.orders)} orders, ${String(walked.worlds)} different records`);
    strict_1.default.ok(walked.worlds > 500, 'the walk must reach many records');
});
