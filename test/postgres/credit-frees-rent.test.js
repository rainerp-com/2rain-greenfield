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
// postgres-suite: postgres-597 (estimate 420 s)
/**
 * CREDIT-FREES-1 on PostgreSQL, PROOF-2 HIRE S38: an issued invoice of 270.00
 * for three days is credited whole and billed again by one press, once.
 */
const node_test_1 = __importDefault(require("node:test"));
const rent = __importStar(require("../helpers/credit-frees-rent.js"));
const proof2_hire_money_js_1 = require("../helpers/proof2-hire-money.js");
const proof2_hire_money_steps_js_1 = require("../helpers/proof2-hire-money-steps.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('rent credited whole is billed again', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('credit-frees-rent', proof2_hire_money_steps_js_1.MONEY_STEPS, async (w) => {
    const r = rent.rentAgain(await (0, proof2_hire_money_js_1.openMoney)(w));
    await t.test('270.00 credited whole: one press drafts 270.00, once', () => rent.creditedWhole(r));
    await t.test('60.00 of 270.00 frees nothing', () => rent.creditedInPart(r));
    await t.test('the credit voided, before and after the days were billed again', () => rent.creditVoided(r));
    await t.test('two credits voided one after the other', () => rent.twoCredits(r));
    await t.test('pressed at once: the days stand on one invoice', () => rent.atOnce(r));
    await t.test('a payment on the credited invoice stays right', () => rent.paidBefore(r));
}));
