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
// postgres-suite: postgres-30 (estimate 745 s)
/**
 * PROOF-2, SCENARIOS-REPAIR.md S1 f and h, S7, S9, S12, S13, S15, S21
 * to S24, S28, S30, S31, S37 and S38: hours and their price, what is found out
 * after the bill, parts by number and at cost, on PostgreSQL. Every expected
 * figure is the scenario's own. "TODAY WRONG" says what the program does now
 * and what is expected; it turns red when the cure is in.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const proof_jobs_js_1 = require("../helpers/proof-jobs.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const days = __importStar(require("../helpers/proof2-repair-hours-days.js"));
const proof2_repair_hours_steps_js_1 = require("../helpers/proof2-repair-hours-steps.js");
const proof2_repair_own_days_js_1 = require("../helpers/proof2-repair-own-days.js");
const proof2_repair_shop_js_1 = require("../helpers/proof2-repair-shop.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('repair jobs, hours and corrections', { timeout: 1_500_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('proof2-repair-hours', proof2_repair_hours_steps_js_1.HOURS_STEPS, async (world) => {
    const w = await (0, proof2_repair_shop_js_1.workshop)(world);
    await w.payRate((await w.job('Pay rate', [])).id, '30');
    const say = (name, run) => t.test(name, () => run(w));
    await say('S1 f a visit billed whole is not billed again when it is raised; the 20.00 more is a line of its own, once', days.visit);
    await say('S1 h an invoice typed by hand for the same customer is named by its number', days.typedFirst);
    await say('S9 the hourly price of a job', days.hourlyPrice);
    await say('S12 a job without a mark is billed when a person presses, 182.00; a part at 0.00 is left out and named', days.freeOfCharge);
    const own = await (0, proof2_repair_own_days_js_1.works)(w);
    await t.test('S12 marked free of charge: the bill buttons are pressed and nothing is owed; the mark off, 182.00', () => (0, proof2_repair_own_days_js_1.markedFree)(w, own));
    await t.test('S7 a job on our own machine costs 37.50 and is not billed when pressed: no invoice', () => (0, proof2_repair_own_days_js_1.onOurOwn)(w, own));
    let agreed;
    await t.test('S13 one agreed price, 150.00 on one line by its own button', async () => {
        agreed = await days.agreedPrice(w);
    });
    await t.test('TODAY WRONG S13: beside the agreed 150.00 the buttons for the real work bill 214.00, 364.00 owed, expected nothing new to bill', () => {
        strict_1.default.deepEqual(agreed, { more: '214.00', owed: '364.00' });
    });
    await say('S15 tax once for the document, 1.01; the test writes its catalog, registration and account', days.tax);
    await say('S21 one clock at a time', days.oneClock);
    await say('S23 typed and clocked hours together', days.typedAndClocked);
    await say('S28 lots and serial numbers', days.lots);
    await say('S30 parts come back at the cost they left at', days.broken);
    await say('S30 a line with 5 parts out is lowered and removed only once they are back', days.lineGone);
    await say('S31 the average to the cent', days.average);
    await say('S32 bought for a job', days.bought);
    await say('S32 goods that name no job stay free where the owner does not say from which step lines wait; with it 2 and 1 are held, in waiting-stock', days.oldestFirst);
    await say('S35 what was held is let go; the 2 still to come stay on the order unless a person takes them off', days.stillToCome);
    await say('S37 14 days to pay', days.dueDay);
    await say('S38 a void whose answer is "do not bill it again" leaves nothing to bill; without an answer the work is billed again', days.voiding);
}));
(0, node_test_1.default)('CANNOT BE SET UP S2 d: a credit for corrected time beside a price of the hour that follows a link', () => {
    const add = (more) => ({
        name: 'Correct time',
        draft: () => ({
            kind: 'declareTimeCorrections',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            ...more,
        }),
    });
    const failed = (step) => (0, three_in_one_setup_js_1.tryStepsOn)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')), [...proof2_repair_hours_steps_js_1.HOURS_STEPS, step]).failed;
    strict_1.default.deepEqual(failed(add({})), [], 'time is corrected all the same');
    strict_1.default.match(failed(add({ credit: (0, proof_names_js_1.entity)(proof_jobs_js_1.CREDIT) }))[0].why, /A stored value cannot read a linked record when the server writes this record itself/u);
});
