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
// postgres-suite: postgres-12 (estimate 852 s)
/**
 * PROOF-1, SCENARIOS-REPAIR.md: repair jobs, billed once. One workshop built by the changes of
 * Customize, its owner signed in and pressing the pages' own buttons.
 */
const node_test_1 = __importDefault(require("node:test"));
const proof_jobs_js_1 = require("../helpers/proof-jobs.js");
const days = __importStar(require("../helpers/proof-repair-days.js"));
const proof_repair_js_1 = require("../helpers/proof-repair.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
(0, node_test_1.default)('repair jobs, billed once', { timeout: 1_500_000 }, (t) => (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
    await (0, proof_repair_js_1.openWorkshop)(shop, [['Oil filter', '200', '7.5']]);
    const day = (0, proof_repair_js_1.repairDay)(shop, shop.o, 'Pilot owner');
    await t.test('S11 an hour without a price is not given away; an hour without a cost is told', () => days.unpriced(shop, day));
    await t.test('S25 an hour costs what it cost on its day', () => days.payRates(shop, day));
    await t.test('S1 a job opened again after its bill is billed once, and undone', () => days.reopenedJob(shop, day));
    await t.test('S1 a two more on a new line', () => days.newLine(shop, day));
    await t.test('S1 b a new price is for the two more only', () => days.newPrice(shop, day));
    await t.test('S1 e a draft grows, no second invoice', () => days.draftGrows(shop, day));
    await t.test('S1 c two windows press Bill at once', () => days.twoPress(shop, day));
    await t.test('TODAY S1 f a line without stock is not billed by the button, and it says so', () => days.visitUnbilled(shop, day));
    await t.test('S36, S37 a cancelled job is not billed; and not cancelled with 3 filters out', () => days.cancelling(shop, day));
    await t.test("S34 completed and closed, with the owner's two rules", () => days.finishing(shop, day));
}, { initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)(proof_jobs_js_1.JOB_STEPS) }));
