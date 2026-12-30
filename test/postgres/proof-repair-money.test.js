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
// postgres-suite: postgres-26 (estimate 773 s)
/**
 * PROOF-1, SCENARIOS-REPAIR.md: repair jobs, corrections. One workshop built by the changes of
 * Customize, its owner signed in and pressing the pages' own buttons.
 */
const node_test_1 = __importDefault(require("node:test"));
const proof_jobs_js_1 = require("../helpers/proof-jobs.js");
const days = __importStar(require("../helpers/proof-repair-days.js"));
const proof_repair_js_1 = require("../helpers/proof-repair.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const three_in_one_js_1 = require("../helpers/three-in-one.js");
(0, node_test_1.default)('repair jobs, corrections', { timeout: 1_500_000 }, (t) => (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
    await (0, proof_repair_js_1.openWorkshop)(shop, [
        ['Oil filter', '200', '7.5'],
        ['Rubber hose', '100', '4'],
        ['Garden hose', '10', '4'],
        ['Short hose', '3', '3.333333'],
    ]);
    const day = (0, proof_repair_js_1.repairDay)(shop, shop.o, 'Pilot owner');
    await (0, proof_repair_js_1.sellHours)(shop.o, '64');
    await (0, proof_repair_js_1.payHours)(shop.o, await day.job('Rates', [(0, proof_repair_js_1.FILTER)('1')]), '30');
    await t.test('S1 g a charge on an issued invoice keeps what it was billed for and is never collected again', () => days.chargeOnce(shop, day));
    await t.test('MAKE 33 three charges, one invoice; a billed charge cannot be changed', () => days.threeCharges(shop, day));
    await t.test('MAKE 1, HIRE S35 a deposit used in step with each bill, each share typed by hand', () => days.depositShares(shop, day));
    await t.test('S37 a job and a charge on one draft', () => days.oneDraft(shop, day));
    await t.test('S2 a one hose came back: credited once; a used credit is refused a void, and it says why', () => days.hoseBack(shop, day));
    await t.test('S2 b one hose was forgotten', () => days.hoseForgotten(shop, day));
    await t.test('S2 f a paid invoice is refused a void, and it says why', () => days.paidInvoice(shop, day));
    await t.test('S30 parts come back at the cost they left at', () => days.averages(shop, day));
    await t.test('S31 the average keeps every cent', () => days.thirds(shop, day));
}, { initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)(proof_jobs_js_1.JOB_STEPS) }));
