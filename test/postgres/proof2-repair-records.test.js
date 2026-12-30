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
// postgres-suite: postgres-332 (estimate 345 s)
/**
 * PROOF-2, SCENARIOS-REPAIR.md S3 to S7, S10, S16 to S18, S20, S39 and S40:
 * machines, estimates, tasks and prices, on PostgreSQL, and the scenarios no
 * change of Customize sets up, in the words they are refused with. Every
 * expected figure is the scenario's own.
 */
const node_test_1 = __importDefault(require("node:test"));
const days = __importStar(require("../helpers/proof2-repair-record-days.js"));
const proof2_repair_refused_js_1 = require("../helpers/proof2-repair-refused.js");
const proof2_repair_records_js_1 = require("../helpers/proof2-repair-records.js");
const proof2_repair_world_js_1 = require("../helpers/proof2-repair-world.js");
for (const [name, run] of [
    [
        'S22, S24: not by the rules of the time clock itself, but by changes of their own',
        proof2_repair_refused_js_1.clockRules,
    ],
    [
        'S5: a condition compares no two links; a rule on an action does, in links-agree',
        proof2_repair_refused_js_1.twoLinks,
    ],
    ['S19: a link for 21 days', proof2_repair_refused_js_1.aDayAtMost],
    ['S38: Void does not wait; S37: Complete bills since STAGE-BILLS-1', proof2_repair_refused_js_1.noStep],
])
    (0, node_test_1.default)(`CANNOT BE SET UP ${name}`, run);
(0, node_test_1.default)('S2 h: a credit line by line, also with two accounts', proof2_repair_refused_js_1.lineCredit);
(0, node_test_1.default)('S3 one of several texts, of those that may be empty', proof2_repair_refused_js_1.oneOfSeveral);
(0, node_test_1.default)('repair records', { timeout: 1_500_000 }, (t) => (0, proof2_repair_world_js_1.withRepairWorld)('proof2-repair-records', [...proof2_repair_records_js_1.RECORD_STEPS, ...proof2_repair_records_js_1.NUMBERED], async (w) => {
    const say = (name, run) => t.test(name, () => run(w));
    await say('S3 a machine archived and restored', days.oneThing);
    await say('S4 one serial, one machine', days.oneSerial);
    await say('S5 only the owner’s machine, by a number typed on both', days.theirMachine);
    await say('S6 a meter does not go backwards in silence', days.meter);
    await say('S7 a job for a customer names one', days.whose);
    await say('S8 estimates and jobs number themselves', days.numbers);
    await say('S10 the price of a part from its cost', days.bands);
    await say('S16, S17 an estimate, and the job a yes makes', days.estimates);
    await say('S18 no is written down', days.declined);
    await say('TODAY WRONG S20: a task of a Draft job is on the list, expected left out; the rest of tasks per person and day passes', days.personTasks);
    await say('S39 due by hours or by date', days.dueFirst);
    await say('S40 the closest rule counts', days.closestRule);
}));
