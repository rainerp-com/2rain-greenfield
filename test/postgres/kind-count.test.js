"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-725 (estimate 260 s)
/**
 * KIND-COUNT-1: the example of the brief, to the number. Three small machines
 * in stock; one is booked by its name, another only asked for by kind.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
(0, node_test_1.default)('by name and by kind, one count', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('kind-count', (0, kind_count_steps_js_1.KIND_STEPS)('stop'), async (w) => {
    await w.clock('2027-06-01T09:00');
    const y = await (0, kind_count_world_js_1.kindYard)(w);
    const [p1, p2, p3] = y.pumps;
    const alder = await y.lineOf('Alder');
    const birk = await y.lineOf('Birk');
    const cedar = await y.lineOf('Cedar');
    await t.test('one by name, one by kind: 1 is free', async () => {
        strict_1.default.equal(await y.free(), 3);
        await alder.unit.hold(p1);
        await alder.unit.confirm();
        strict_1.default.equal(await y.free(), 2);
        strict_1.default.equal(await birk.asks.hold('1'), 'succeeded');
        strict_1.default.equal(await birk.asks.confirm(), 'succeeded');
        strict_1.default.equal(await y.free(), 1);
    });
    await t.test('the asked-for one cancelled: 2 are free', async () => {
        strict_1.default.equal(await birk.asks.cancel(), 'succeeded');
        strict_1.default.equal(await y.free(), 2);
        strict_1.default.equal(await birk.asks.hold('1'), 'succeeded');
        strict_1.default.equal(await birk.asks.confirm(), 'succeeded');
        strict_1.default.equal(await y.free(), 1);
    });
    await t.test('one is lost: 0 is free, and two are refused', async () => {
        strict_1.default.match(await cedar.asks.hold('2'), /booking\.classCapacityTaken/u);
        await w.move(several_units_js_1.PUMP, p3, 'report_lost');
        strict_1.default.equal(await y.free(), 0);
        strict_1.default.match(await cedar.asks.hold('1'), /booking\.classCapacityTaken/u);
        // By name the last one is as taken as by kind.
        await strict_1.default.rejects(cedar.unit.hold(p2), /booking\.classCapacityTaken/u);
    });
    await t.test('picked at the hand-over: by name, and out', async () => {
        strict_1.default.equal(await y.pieces(), '3/0');
        strict_1.default.equal(await birk.asks.choose(p2), 'succeeded');
        strict_1.default.equal(await y.live(birk.unit.line, kind_count_steps_js_1.BY_KIND), undefined);
        const named = await y.live(birk.unit.line, several_units_js_1.SLOT);
        strict_1.default.equal(named?.state, 'confirmed');
        strict_1.default.equal(await y.free(), 0);
        await w.clock('2027-06-10T09:30');
        await y.handOver(birk.unit.line, 'start');
        strict_1.default.equal(await y.pieces(), '2/1');
        strict_1.default.equal(await y.free('2027-06-11T09:00', '2027-06-12T09:00'), 0);
    });
    await t.test('back a day late: that day counts', async () => {
        await w.move(several_units_js_1.PUMP, p3, 'find');
        await w.clock('2027-06-13T08:00');
        // One is late, one was never handed over, one is found again.
        strict_1.default.equal(await y.free('2027-06-13T09:00', '2027-06-14T09:00'), 2);
        await y.handOver(birk.unit.line, 'return');
        strict_1.default.equal(await y.pieces(), '3/0');
        strict_1.default.equal(await y.free('2027-06-13T09:00', '2027-06-14T09:00'), 3);
    });
}));
