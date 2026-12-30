"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-292 (estimate 110 s)
/**
 * WHOLE-SHOPS-1, the exchange of its hire alone, on PostgreSQL: the first
 * machine comes back into stock as the other goes out.
 * `whole-shop-rental.test.ts` runs the same exchange by clicking; it is too
 * long to run twice for a control, so the control stands on this file.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const unit_exchange_world_js_1 = require("../helpers/unit-exchange-world.js");
const time_clock_world_js_1 = require("../helpers/time-clock-world.js");
const w = (0, unit_exchange_world_js_1.exchangeWorld)('whole-shops-exchange');
(0, node_test_1.default)('an exchange brings the first machine back and takes the other out, never two with one customer', async () => {
    const { u } = w;
    const [first, other] = [await u.stockedUnit(), await u.stockedUnit()];
    const visit = await u.confirmedVisit(first.unit);
    const handed = await visit.handOver();
    /** On the shelf and with the customer: of the first, then of the other. */
    const stock = async () => [
        ...(await u.sides(first)),
        ...(await u.sides(other)),
    ];
    strict_1.default.deepEqual(await stock(), [0, 1, 1, 0]);
    strict_1.default.equal(await (0, time_clock_world_js_1.outcome)(w.exchange(visit, other.unit, handed.revision)), 'succeeded', 'Exchange Machines: refused, not done');
    strict_1.default.deepEqual(await stock(), [1, 0, 0, 1], 'two machines out, or none');
});
