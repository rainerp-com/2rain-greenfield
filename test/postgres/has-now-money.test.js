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
// postgres-suite: postgres-538 (estimate 229 s)
/**
 * HAS-NOW-1, review round 1 (B1): a record with money owed goes on being
 * billed and paid while its unit is out. What a customer pays is never refused
 * because a thing is out; voiding the record, which ends it, is.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importStar(require("node:test"));
const booking_edges_exchange_js_1 = require("../helpers/booking-edges-exchange.js");
const has_now_world_js_1 = require("../helpers/has-now-world.js");
let opened;
const shared = () => (opened ??= (0, has_now_world_js_1.moneyWorld)('has-now-money'));
(0, node_test_1.after)(async () => {
    await (await opened)?.close().catch(() => undefined);
});
const refusal = async (run) => run.then(() => null, (error) => error);
(0, node_test_1.default)('a hire is billed, paid in part and paid in full while its unit is out', async () => {
    const w = await shared();
    const note = await w.note();
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.NOTE, 'Hire billed', await w.trailer(), false, {}, note.id);
    await hire.handOver();
    strict_1.default.equal(await refusal(note.issue()), null, 'the bill of a hire cannot be issued while its unit is out');
    strict_1.default.equal(await w.state(has_now_world_js_1.NOTE, note.id), 'open');
    strict_1.default.equal(await refusal(w.pay(note.id, '40')), null);
    strict_1.default.equal(await w.state(has_now_world_js_1.NOTE, note.id), 'partially_settled');
    strict_1.default.equal(await refusal(w.pay(note.id, '60')), null, 'a customer’s payment is refused because a unit is out');
    strict_1.default.equal(await w.state(has_now_world_js_1.NOTE, note.id), 'settled');
    await hire.giveBack();
});
(0, node_test_1.default)('voided, which ends it, only once the unit is back', async () => {
    const w = await shared();
    const note = await w.note();
    const hire = await (0, booking_edges_exchange_js_1.booked)(w, has_now_world_js_1.NOTE, 'Hire voided', await w.trailer(), false, {}, note.id);
    await hire.handOver();
    await note.issue();
    const refused = await refusal(note.void());
    strict_1.default.equal(await w.state(has_now_world_js_1.NOTE, note.id), 'open', 'the hire was voided while its unit is out');
    strict_1.default.match(String(refused?.message), /cannot go ahead while this record has an open booking: Loader \(in use\)\. Cancel or return the booking first/u);
    await hire.giveBack();
    strict_1.default.equal(await refusal(note.void()), null);
    strict_1.default.equal(await w.state(has_now_world_js_1.NOTE, note.id), 'void');
});
