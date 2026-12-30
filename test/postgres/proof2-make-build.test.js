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
// postgres-suite: postgres-74 (estimate 600 s)
/**
 * PROOF-2, SCENARIOS-MAKE.md 2, 12, 22 to 28, 36, 38 and 41: a workshop whose
 * work orders take parts, clock time, order what is missing and put what they
 * make into stock and into the fleet, on PostgreSQL. Set up by the changes of
 * Customize; every record and press goes through the operation its page sends,
 * and every expected figure is the scenario's own. "TODAY WRONG" states what
 * the program does now beside what the scenario expects, and turns red when
 * the cure is in.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof2_make_build_js_1 = require("../helpers/proof2-make-build.js");
const days = __importStar(require("../helpers/proof2-make-build-days.js"));
const proof2_make_open_js_1 = require("../helpers/proof2-make-open.js");
const proof2_make_world_js_1 = require("../helpers/proof2-make-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
(0, node_test_1.default)('a workshop that builds for stock and for its fleet', { timeout: 1_800_000 }, (t) => (0, proof2_make_open_js_1.withMakeWorld)('proof2-make-build', proof2_make_build_js_1.BUILD_STEPS, async (company) => {
    const w = await (0, proof2_make_world_js_1.workshop)(company);
    await w.enableAll();
    let margin;
    await t.test('26 parts cost what they really cost, 28 and a section 212.50 with labour and outside work', async () => {
        margin = await days.costAndMargin(w);
    });
    await t.test('28 600.00 billed less 212.50 of cost with the labour is one margin of 387.50', () => {
        strict_1.default.equal(margin, '387.50');
    });
    let fleet;
    let building;
    await t.test('2 two carts without labour, 326.50 each, out on hire, and everything back; 41 numbers', async () => {
        fleet = await days.cartsWithoutLabour(w, (net) => {
            building = net;
        });
    });
    await t.test('TODAY WRONG 2: while the carts are built 551.00 stands in cost of goods sold and 102.00 in expense, expected 0.00 there', () => {
        strict_1.default.deepEqual(building, {
            '1200': '-551.00',
            '2000': '-102.00',
            '5000': '551.00',
            '6000': '102.00',
        });
    });
    await t.test('TODAY WRONG 2: a cart in the fleet is still stock, 2 / 653.00, expected an asset and 1 in stock', () => {
        strict_1.default.equal(fleet, '2 / 653.00');
    });
    await t.test('TODAY WRONG 2: a cart costs 326.50 when it is sold, expected 450.00 with 247.00 of labour', async () => {
        strict_1.default.deepEqual(await days.cartSold(w), {
            before: '0.00',
            cost: '326.50',
        });
    });
    await t.test('2 1,000.00 over three units: no cent is lost', async () => {
        strict_1.default.deepEqual(await days.thirds(w), ['333.34', '333.33', '333.33']);
    });
    await t.test('41 two finished units are two records, once; SN-2 archived stays away', async () => {
        strict_1.default.deepEqual(await days.unitRecords(w), {
            both: ['SN-1', 'SN-2'],
            after: ['SN-1'],
        });
    });
    await t.test('36 the work order never invoices', () => days.neverInvoices(w));
    await t.test('27 outside work of 102.00 on order stands on the job with its amount', async () => {
        const ordered = await days.outsideWork(w);
        strict_1.default.match(ordered, /1 EA on order/u);
        strict_1.default.match(ordered, /1 EA — 0 EA CAD 102\.00/u);
        strict_1.default.match(ordered, /Suppliers still have to deliver or bill CAD 102\.00 for this record, before tax\./u);
    });
    let opened;
    await t.test('23 a missing part is ordered and kept for the work order', async () => {
        opened = await days.missingParts(w);
    });
    await t.test('23 with 2 of 5 on the shelf the 2 are held at once, and 3 are still to order', () => {
        strict_1.default.match(String(opened), /2 EA here and held for this record/u);
        strict_1.default.match(String(opened), /Sample VALVE: 3 EA still to order\./u);
    });
    await t.test('24 goods that name nobody stay free where the owner does not say from which step lines wait; with it 4 and 2 are held, in waiting-stock', async () => {
        strict_1.default.deepEqual(await days.whoWaits(w), ['0', '0']);
    });
    await t.test('25 kit parts and materials are needed once, and what is not stock does not stop it', async () => {
        strict_1.default.equal(await days.kitParts(w), 'done');
    });
    await t.test('38 what stops a work order from being cancelled', () => days.cancelling(w));
    let running;
    await t.test('22, 12 hours by task and by section', async () => {
        running = await days.hoursOfTasks(w);
    });
    await t.test('22 a clock that has run for 0.50 h is counted: 2.75, and what has ended stays 2.25', () => {
        strict_1.default.deepEqual(running, { shown: '2.75', ended: '2.25' });
    });
}));
(0, node_test_1.default)('CANNOT BE SET UP 28, 22: what an hour on a task costs', () => {
    const at = (name) => proof2_make_build_js_1.BUILD_STEPS.findIndex((step) => step.name === name);
    const steps = [
        // What brings goods in at a cost, before a work order takes them at one.
        ...proof2_make_build_js_1.BUILD_STEPS.slice(at('Purchase orders'), at('Goods receipts') + 1),
        ...proof2_make_build_js_1.BUILD_STEPS.slice(at('Work orders'), at('People clock in on a task') + 1).filter((step) => !/^Cancel|agreed price/u.test(step.name)),
        proof2_make_build_js_1.taskLabour,
    ];
    strict_1.default.throws(() => (0, three_in_one_setup_js_1.composeSteps)(steps), /Time clocked on Tasks has no pay rate and cannot be billed yet: they are lines of Jobs, and only time clocked on the Jobs itself can\./u);
});
