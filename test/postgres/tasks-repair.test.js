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
// postgres-suite: postgres-823 (estimate 480 s)
/**
 * TASKS-REPAIR: tasks 7, 15, 17, 19, 20, 21, 24, 26, 27 and 29 of the forty,
 * one after the other in one company that starts blank, each done, undone and
 * done once more with the amounts of the text.
 * The record is `docs/execution/packets/TASKS-REPAIR.md`.
 */
const node_test_1 = __importDefault(require("node:test"));
const days = __importStar(require("../helpers/tasks-repair-days.js"));
const tasks_repair_world_js_1 = require("../helpers/tasks-repair-world.js");
(0, node_test_1.default)('the ten repair tasks', { timeout: 1_500_000 }, (t) => (0, tasks_repair_world_js_1.withShop)('tasks-repair', async (s) => {
    const n = await days.arranged(s);
    let j1 = '';
    let bill = '';
    await t.test('7 a job is Draft, Open and Closed; a change nobody approved changes nothing', () => days.setUpJobs(s, n));
    await t.test('15 the technician opens J-1 with its story and two photos, and the office sees them; a job is cancelled', async () => {
        j1 = await days.takeIn(s, n);
    });
    await t.test('15 a photo is taken off with a reason: one is left; put back: two', () => days.photoTakenOff(s, j1));
    await t.test('17 2 pumps at 52.00 for J-1, received by the office, billed and paid', () => days.pumpsForAJob(s, n, j1));
    await t.test('19 three hours on J-1 with a note, taken off, again', () => days.clockTheWork(s, j1));
    await t.test('20 two pumps taken, one put back: 104.00, then 52.00; undone, again', () => days.takeParts(s, n, j1));
    await t.test('21 980.00 is the office’s to approve, 1,450.00 and 1,000.00 are Nora’s; a changed estimate asks again', () => days.largeEstimate(s, n));
    await t.test('24 3 h at 95.00 and a pump at 88.00: 373.00 billed and paid; void, and again', async () => {
        bill = await days.billTheRepair(s, n, j1);
    });
    await t.test('26 two forgotten hours: 190.00, once; 142.50 before the issue, a credit of 47.50 after it', () => days.forgottenHour(s, n));
    await t.test('27 1,262 is 12 hours over, 1,226 has 24 left, after the service 1,512', () => days.serviceDue(s, n));
    await t.test('29 45.00 credited and paid back: 328.00; undone 373.00; again', () => days.complaint(s, n, { j1, bill }));
    await t.test('the books and the shelf at the end', () => days.atTheEnd(s, n));
}));
