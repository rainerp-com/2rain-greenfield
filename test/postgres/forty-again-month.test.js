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
// postgres-suite: postgres-683 (estimate 270 s)
/**
 * FORTY-AGAIN-1: tasks 37, 38 and 40 of the forty everyday tasks, by clicking
 * in the real sign-in, over the last month that is over: what each machine
 * earned, the budget beside what happened, and the month closed, opened and
 * closed again; and of task 8 the month's share of the insurance, which waits
 * for the month's end. The record is docs/execution/packets/FORTY-AGAIN-1.md.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const forty_again_design_js_1 = require("../helpers/forty-again-design.js");
const month = __importStar(require("../helpers/forty-again-month.js"));
const three_in_one_js_1 = require("../helpers/three-in-one.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('a month is read by machine, compared and closed', (t) => (0, three_in_one_js_1.withThreeInOne)(t, async (shop) => {
    const company = await month.theMonth(shop);
    const theo = await (0, three_in_one_js_1.invitePerson)(shop, {
        name: 'Theo Marsh',
        role: forty_again_design_js_1.DESK.name,
        company,
    });
    await theo.home();
    const priya = await (0, three_in_one_js_1.invitePerson)(shop, {
        name: 'Priya Holt',
        role: forty_again_design_js_1.OFFICE.name,
        company,
        computer: '127.0.0.4',
    });
    await priya.home();
    shop.mark('the month, the desk and the office');
    await month.budgetEntered(shop);
    await month.hiresBilled(theo);
    await month.whatEachEarned(shop);
    shop.mark('37');
    await month.monthOfInsurance(shop, priya);
    shop.mark('8, its month');
    await month.depreciated(shop);
    await month.budgetCompared(shop);
    shop.mark('38');
    strict_1.default.deepEqual(await month.monthClosed(shop), {
        '1010': '28910.00',
        '1100': '1770.00',
        '1400': '1320.00',
        '1500': '28800.00',
        '1590': '-600.00',
        '3000': '-60000.00',
        '4000': '-1770.00',
        '6000': '970.00',
        '6200': '600.00',
    });
    shop.mark('40');
}, { worker: true, initial: () => (0, three_in_one_setup_js_1.threeInOneInitial)((0, forty_again_design_js_1.TEN_STEPS)()) }));
