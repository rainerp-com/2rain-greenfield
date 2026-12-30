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
// postgres-suite: postgres-328 (estimate 348 s)
/**
 * BOOKING-EDGES-1, round 6, with UNIT-EXCHANGE-1: a hire takes a loader out by
 * its own action, and its booking exchanges it for another. From that moment
 * the hire has the other one: the first is nobody's and comes back by its own
 * rule, the second cannot be booked away, and the hire's next action moves the
 * second, never the first. The link of the hire stays as it was signed. The
 * same with a role that moves stock and with one that does not: the booking
 * engine is called by two different writers.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const booking_edges_hires_js_1 = require("../helpers/booking-edges-hires.js");
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('booking-edges-exchange', (0, booking_edges_world_js_1.edgesRelease)((0, booking_edges_hires_js_1.changes)(), ['in_repair', ...booking_edges_hires_js_1.STOPPED])));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const stocked = (type) => type === booking_edges_hires_js_1.HIRES[0];
const HELD = 'MODULE_RECORD_STILL_HELD';
for (const type of booking_edges_hires_js_1.HIRES)
    (0, node_test_1.default)(`an exchanged loader passes the hold on, and the hire acts on the one it has (${type === booking_edges_hires_js_1.HIRES[0] ? 'stock moves too' : 'no stock'})`, async () => {
        const w = await shared();
        const code = type === booking_edges_hires_js_1.HIRES[0] ? 'X' : 'Y';
        const UNIT = booking_edges_hires_js_1.BOOKS[type];
        const [first, second] = (await (0, booking_edges_hires_js_1.loaders)(w, type, code));
        const hire = await (0, booking_edges_exchange_js_1.booked)(w, type, `Hire ${code}`, first, stocked(type));
        await hire.handOver();
        strict_1.default.deepEqual(await hire.act('start'), [first, 'move']);
        strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(UNIT, first, 'take_back')), HELD);
        await hire.exchange(second);
        // The first is nobody's: it comes back by its own rule.
        strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(UNIT, first, 'take_back')), null, 'the hire still has the loader that came back');
        strict_1.default.equal(await w.state(UNIT, first), 'available');
        // The second is the hire's from that very moment.
        const [was, is] = [
            (await (0, booking_edges_exchange_js_1.holds)(w, first)).at(-1),
            (await (0, booking_edges_exchange_js_1.holds)(w, second)).at(-1),
        ];
        strict_1.default.deepEqual([is.holder, is.source, is.until], [hire.id, 'exchange', null], 'the hire does not have the loader that went out');
        strict_1.default.equal(was.until, is.from, 'no moment is lost or counted twice');
        // And it stands where the first one stood, by its own action.
        strict_1.default.equal(await w.state(UNIT, second), 'out', 'the loader that went out can still be booked');
        strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(UNIT, second, 'take_back')), HELD, 'the loader that went out can be booked away');
        // Another hire that ends does not bring it back either, and the first
        // loader goes on its next hire meanwhile.
        const next = await (0, booking_edges_exchange_js_1.booked)(w, type, `Hire ${code} next`, first, stocked(type));
        await next.handOver();
        strict_1.default.deepEqual(await next.act('start'), [first, 'move']);
        // The hire ends: the loader it has now goes to the check, not the one its
        // link names, which is out with somebody else.
        strict_1.default.deepEqual(await hire.act('end'), [second, 'move'], 'the hire moved the loader it was first given');
        strict_1.default.equal(await w.state(UNIT, second), 'awaiting_check');
        strict_1.default.equal(await w.state(UNIT, first), 'out');
        await hire.giveBack();
        strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(UNIT, second, 'checked')), null);
        strict_1.default.deepEqual(await next.act('end'), [first, 'move']);
        await next.giveBack();
    });
(0, node_test_1.default)('returned before the hire ends, and exchanged twice or before the hand-over: always the loader of the booking', async () => {
    const w = await shared();
    const type = booking_edges_hires_js_1.HIRES[1];
    const UNIT = booking_edges_hires_js_1.BOOKS[type];
    const [a, b, c] = (await (0, booking_edges_hires_js_1.loaders)(w, type, 'Z', 3));
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, type, 'Hire Z', a);
    // Before the hand-over the booking takes the other one; nobody had it yet.
    await hire.exchange(b);
    await hire.handOver();
    strict_1.default.deepEqual(await hire.act('start'), [b, 'move'], 'the hire took the loader it no longer books');
    strict_1.default.equal(await w.state(UNIT, a), 'available');
    strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(UNIT, b, 'take_back')), HELD);
    await hire.exchange(c);
    strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(UNIT, b, 'take_back')), null);
    strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(UNIT, c, 'take_back')), HELD);
    // Moved on by hand it still is the hire's, and another one would take over
    // the stage the hire's own Start gave, not where this one is by now. (Where
    // no action leads there: `booking-edges-exchange-return.test.ts`.)
    await w.move(UNIT, c, 'take_to_check');
    const stage = await hire.stage(a);
    strict_1.default.deepEqual([stage?.fromStateId, stage?.toStateId, stage?.firstStateId], ['available', 'out', 'awaiting_check'].map((local) => `${agent_world_js_1.NS}:state.${UNIT}_${local}`));
    strict_1.default.equal(stage?.operationId, (0, booking_edges_world_js_1.op)(`${UNIT}_action_hand_out`));
    strict_1.default.equal(await w.state(UNIT, a), 'available');
    strict_1.default.equal((await (0, booking_edges_exchange_js_1.holds)(w, c)).at(-1).until, null);
    // The return ends the booking; the hire's own end lets go of that one.
    await hire.giveBack();
    strict_1.default.deepEqual(await hire.act('end'), [c, 'alreadyMoved']);
    strict_1.default.equal(await w.state(UNIT, c), 'awaiting_check');
    strict_1.default.equal(await w.state(UNIT, a), 'available');
    strict_1.default.equal(await (0, booking_edges_exchange_js_1.refused)(w.move(UNIT, c, 'checked')), null);
});
