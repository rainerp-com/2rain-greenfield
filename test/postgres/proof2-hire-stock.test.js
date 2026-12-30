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
// postgres-suite: postgres-117 (estimate 520 s)
/**
 * PROOF-2, SCENARIOS-HIRE.md S21 to S26, S30, S38 and S40 with pumps that are
 * stock: a hand-over or a return is put right, the rent stops or the pump is
 * down, and the jobs of the driver move it. Every figure is the scenario's own.
 */
const node_test_1 = __importDefault(require("node:test"));
const stock = __importStar(require("../helpers/proof2-hire-stock.js"));
const proof2_hire_stock_steps_js_1 = require("../helpers/proof2-hire-stock-steps.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('hires put right, pumps in stock', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('proof2-hire-stock', proof2_hire_stock_steps_js_1.LATER_STEPS, async (w) => {
        const s = await stock.openStock(w);
        await t.test('S22, S38 the hand-over was typed wrong', () => stock.handOverWrong(s));
        await t.test('S22, S38 330.00 credited whole: the page tells a person to bill 270.00 by hand, no button does', () => stock.creditedWhole(s));
        await t.test('S23 it never left', () => stock.neverLeft(s));
        await t.test('S23 once the agreed hours are over, a hand-over that was taken back is recorded again: 2/1, and 270.00', () => stock.neverLeftThenOver(s));
        await t.test('S24 the return was typed wrong', () => stock.returnWrong(s));
        await t.test('S25 the rent stops before the pump is back', () => stock.rentStops(s));
        await t.test('S26 out of order while it is with the customer', () => stock.outOfOrder(s));
        await t.test('S21 the jobs put the hire out and take it back', () => stock.deliveryJob(s));
        await t.test('S19 a job with recorded work is called off and kept', () => stock.workKept(s));
        await t.test('S30 a lost pump is charged once, and credited', () => stock.lostCharge(s));
        await t.test('CANNOT BE SET UP S40: a hire books one pump at a time', () => stock.twoPumps(s));
    });
});
