"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-433 (estimate 300 s)
/**
 * PROOF-2, SCENARIOS-REPAIR.md S2 c, d, e and g, S21, S22 and S24, and
 * SCENARIOS-HIRE.md S34: what batch 270 cures, on PostgreSQL, with the
 * scenarios' own figures. They were TODAY WRONG or CANNOT BE SET UP before.
 */
const node_test_1 = __importDefault(require("node:test"));
const proof2_cured_js_1 = require("../helpers/proof2-cured.js");
const proof2_repair_shop_js_1 = require("../helpers/proof2-repair-shop.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
(0, node_test_1.default)('what batch 270 cures', { timeout: 1_500_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('proof2-cured', proof2_cured_js_1.CURED_STEPS, async (world) => {
    const w = await (0, proof2_repair_shop_js_1.workshop)(world);
    await w.setRates((await w.job('Pay rate', [])).id, '64', '30');
    const days = await (0, proof2_cured_js_1.corrected)(w);
    await t.test('S2 c a forgotten half hour is billed once, 32.00, and costs 105.00', days.forgotten);
    await t.test('S2 d half an hour too much: a credit of 32.00, 215.00 owed, 75.00 of labour', days.tooMuch);
    await t.test('S2 e a draft with the old hours is not issued; billed again it is 215.00', days.stillDraft);
    await t.test('S24 the clock is corrected, with a reason', days.clock);
    await t.test('S21 no clock starts on a Draft, Cancelled or Closed job', days.stages);
    await t.test('S22 the working day beside the job', days.wholeDay);
    await t.test('HIRE S34 tax by the code of each line, and S2 g a credit line by line with its tax', () => (0, proof2_cured_js_1.byLine)(w));
}));
