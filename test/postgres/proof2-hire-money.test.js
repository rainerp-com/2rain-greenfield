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
// postgres-suite: postgres-148 (estimate 480 s)
/**
 * PROOF-2, SCENARIOS-HIRE.md S7, S9, S32, S33, S35 and S38: a price for each
 * kind of pump, a discount for one hire, fees beside the rent, hours that are
 * included, the deposit and a wrong invoice. Every amount is the scenario's own.
 */
const node_test_1 = __importDefault(require("node:test"));
const money = __importStar(require("../helpers/proof2-hire-money.js"));
const proof2_hire_money_steps_js_1 = require("../helpers/proof2-hire-money-steps.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('hires, prices by kind and money', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('proof2-hire-money', proof2_hire_money_steps_js_1.MONEY_STEPS, async (w) => {
        const m = await money.openMoney(w);
        await t.test('S7 a price for each kind of pump, and Birk’s own', () => money.kindsOfPump(m));
        await t.test('S9 a discount for one hire, and taken off again', () => money.discount(m));
        await t.test('S32 fees beside the rent, each billed once and credited; an invoice for each button', () => money.feesBeside(m));
        await t.test('S33 more hours than agreed are shown, never charged', () => money.hoursOver(m));
        await t.test('S35 a deposit held, used, taken back and given back', () => money.deposit(m));
        await t.test('S44 a hire that holds a deposit is not removed', () => money.heldStays(m));
        await t.test('S38 an issued invoice is credited, never edited', () => money.wrongInvoice(m));
    });
});
