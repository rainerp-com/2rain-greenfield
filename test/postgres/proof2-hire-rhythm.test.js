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
// postgres-suite: postgres-167 (estimate 460 s)
/**
 * PROOF-2, SCENARIOS-HIRE.md S5, S13, S39 and S43: bills along the way in two
 * rhythms, at the price reached with percentages, prepared when due, and the
 * customers who may not hire. Every amount is the scenario's own.
 */
const node_test_1 = __importDefault(require("node:test"));
const proof2_hire_money_steps_js_1 = require("../helpers/proof2-hire-money-steps.js");
const rhythm = __importStar(require("../helpers/proof2-hire-rhythm.js"));
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('hires, bills along the way', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('proof2-hire-rhythm', proof2_hire_money_steps_js_1.RHYTHM_STEPS, async (w) => {
        const r = await rhythm.openRhythm(w);
        await t.test('S5 28 days and calendar month: 2,010.00 each', () => rhythm.rhythms(r));
        await t.test('S13 billed when the 28-day price is reached', () => rhythm.reachedPrice(r));
        await t.test('S39 drafts are prepared, and nobody issues them', () => rhythm.preparedDrafts(r));
        await t.test('S43 a customer who ended, or who may only buy', () => rhythm.notAllowed(r));
    });
});
