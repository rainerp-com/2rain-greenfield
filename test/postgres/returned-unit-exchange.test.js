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
// postgres-suite: postgres-239 (estimate 402 s)
/**
 * GREEN-TAG-1 (review round 3) with UNIT-EXCHANGE-1: the unit that comes back
 * in an exchange gets its check in the same transaction, about that unit and
 * not the one the record signed for; and a record's own action after an
 * exchange opens its check about the unit it has now, which takes it over. The
 * same with a role that moves stock and with one that does not.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const booking_edges_hires_js_1 = require("../helpers/booking-edges-hires.js");
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const returned_unit_exchange_js_1 = require("../helpers/returned-unit-exchange.js");
let opened;
const shared = () => (opened ??= (0, booking_edges_world_js_1.edgesWorld)('returned-unit-exchange', (0, booking_edges_world_js_1.edgesRelease)((0, returned_unit_exchange_js_1.withChecks)())));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
const stocked = (type) => type === booking_edges_hires_js_1.HIRES[0];
const said = (run) => run.then(() => null, (error) => error.message);
const checksOf = async (w, type, name) => (await w.world.list(`${agent_world_js_1.NS}:query.${returned_unit_exchange_js_1.CHECKS[type]}_list`)).filter((row) => row.values[`${agent_world_js_1.NS}:field.${returned_unit_exchange_js_1.CHECKS[type]}_name`] === name);
for (const type of booking_edges_hires_js_1.HIRES)
    (0, node_test_1.default)(`the unit that comes back in an exchange gets its check, and the record ends with a check of the one it has (${stocked(type) ? 'stock moves too' : 'no stock'})`, async () => {
        const w = await shared();
        const code = stocked(type) ? 'R' : 'Q';
        const UNIT = booking_edges_hires_js_1.BOOKS[type];
        const CHECK = returned_unit_exchange_js_1.CHECKS[type];
        const [first, second, third] = (await (0, booking_edges_hires_js_1.loaders)(w, type, code, 3));
        const hire = await (0, booking_edges_exchange_js_1.booked)(w, type, `Hire ${code}`, third, stocked(type));
        // Before the hand-over nothing comes back, so nothing is checked.
        strict_1.default.equal(await hire.exchangeTwice(first), null, 'a check was opened for a unit that was never out');
        strict_1.default.equal((await checksOf(w, type, `Hire ${code}`)).length, 0);
        await hire.handOver();
        await hire.act('start');
        strict_1.default.equal(await w.state(UNIT, first), 'out');
        const check = await (0, pool_of_one_js_1.onPoolOfOne)('an exchange that opens a check', () => hire.exchangeTwice(second));
        strict_1.default.ok(check, 'the unit came back without a check');
        strict_1.default.equal((await checksOf(w, type, `Hire ${code}`)).length, 1);
        strict_1.default.equal(await w.state(CHECK, check), 'checking');
        strict_1.default.deepEqual([await w.state(UNIT, first), await w.state(UNIT, second)], ['awaiting_check', 'out']);
        const now = async (unit) => (await (0, booking_edges_exchange_js_1.holds)(w, unit)).filter((r) => !r.until).map((r) => r.holder);
        strict_1.default.deepEqual([await now(first), await now(second)], [[check], [hire.id]]);
        // One hire has it in two ways, by the exchange and by the hand-over; the
        // one that came back is nobody's by a booking.
        strict_1.default.deepEqual([await (0, booking_edges_exchange_js_1.bookedOut)(w, first), await (0, booking_edges_exchange_js_1.bookedOut)(w, second)], [[], [hire.id]]);
        strict_1.default.match((await said(w.move(UNIT, first, 'checked'))) ?? 'free', new RegExp(`${returned_unit_exchange_js_1.LABELS[type]} Hire ${code} still holds it`, 'u'));
        const press = async (of, record, action) => w.confirm(of, action, await w.review(of, record, action));
        await press(CHECK, check, 'pass');
        strict_1.default.equal(await w.state(UNIT, first), 'available');
        // The hire still names the unit it signed for; it ends with the other.
        const kind = stocked(type) ? 'Fleet units' : 'Trailers';
        strict_1.default.deepEqual(await w.warnings(type, hire.id, 'end'), [
            `The ${returned_unit_exchange_js_1.LABELS[type]} record it opens then has ${kind} Loader ${code}2, and this record no longer has it.`,
        ]);
        const reviewed = await w.review(type, hire.id, 'end');
        const last = (await w.confirm(type, 'end', reviewed)).opened.recordId;
        strict_1.default.equal(await w.state(UNIT, second), 'awaiting_check');
        strict_1.default.deepEqual(await now(second), [last]);
        // Each unit that came back has one check in the database, not two.
        strict_1.default.deepEqual([
            await (0, returned_unit_exchange_js_1.checksAbout)(w, CHECK, first),
            await (0, returned_unit_exchange_js_1.checksAbout)(w, CHECK, second),
            await (0, returned_unit_exchange_js_1.checksAbout)(w, CHECK, third),
        ], [[check], [last], []]);
        // It counts only while the check's own link names that very unit.
        strict_1.default.match((await said(w.move(UNIT, second, 'checked'))) ?? 'free', new RegExp(`${returned_unit_exchange_js_1.LABELS[type]} Hire ${code} still holds it`, 'u'), 'the check is about the unit the record signed for');
        const [was, is] = (await (0, booking_edges_exchange_js_1.holds)(w, second)).slice(-2);
        strict_1.default.deepEqual([was.holder, is.source], [hire.id, 'opened']);
        strict_1.default.equal(was.until, is.from, 'the unit was nobody’s for a moment');
        // Written off without a step of its own: the unit is brought back by hand.
        await w.move(CHECK, last, 'write_off');
        strict_1.default.deepEqual(await now(second), []);
        strict_1.default.equal(await said(w.move(UNIT, second, 'checked')), null);
        strict_1.default.equal(await w.state(UNIT, second), 'available');
    });
