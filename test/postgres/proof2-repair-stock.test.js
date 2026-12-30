"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-435 (estimate 300 s)
/**
 * PROOF-2, SCENARIOS-REPAIR.md S14, S26, S27, S29, S33, S34, S36, S37 and S41:
 * parts an open job holds, other costs on the same invoice, finishing and
 * cancelling, on PostgreSQL. Every expected figure is the scenario's own.
 * "TODAY WRONG" says what the program does now and what is expected; it turns
 * red when the cure is in.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof2_repair_shop_js_1 = require("../helpers/proof2-repair-shop.js");
const days = __importStar(require("../helpers/proof2-repair-stock-days.js"));
const proof2_repair_stock_steps_js_1 = require("../helpers/proof2-repair-stock-steps.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
(0, node_test_1.default)('repair jobs, stock and finishing', { timeout: 1_500_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('proof2-repair-stock', proof2_repair_stock_steps_js_1.STOCK_JOB_STEPS, async (world) => {
    const w = await (0, proof2_repair_shop_js_1.workshop)(world);
    const other = await world.secondCompany('Southfield', 'SOUTH');
    const south = await days.southfield(await (0, proof2_repair_shop_js_1.workshop)(world.over(other), w.ana));
    const before = await south();
    strict_1.default.equal(before.books['1100'], '100.00');
    const say = (name, run) => t.test(name, () => run(w));
    await say('S14 other costs on the same invoice', days.fiveOnOne);
    await say('S26 a part added to an open job is held at once', days.asksForAPart);
    await say('S27 held, taken, still owed', days.owedAndHeld);
    await say('S29 parts that are not from our shelf', days.notOurs);
    await say('S33 work done by another shop: 120.00 from the order, 135.00 once billed, 120.00 again', days.anotherShop);
    await say('S33 billed at 110.00: the other 10.00 still counts as ordered, the line 12.00 less, and nothing moves by itself', days.cheaperShop);
    await say('a cost changes on a drafted and on an issued bill, up and down', days.changedCost);
    await say('0.34 plus 20 % is 0.41 on the line, on the bill and in the books', days.roundedOnce);
    await say('S34 complete, close, reopen', days.finishing);
    await say('S34 a task is added while Complete is pressed', days.atOnce);
    await say('S36 a job on an issued invoice is not cancelled, and is told its number', days.cancelBilled);
    await say('S37 a Draft job is not billed', days.draftBill);
    await t.test('S41 the other company sees nothing of this', async () => {
        strict_1.default.deepEqual(await south(), before);
    });
}));
