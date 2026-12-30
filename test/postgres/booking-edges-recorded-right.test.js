"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-263 (estimate 386 s)
/** BOOKING-EDGES-1, review round 9: a recorded dead end that was put right later
 * (`test/helpers/booking-edges-recorded.ts`). */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booking_edges_recorded_js_1 = require("../helpers/booking-edges-recorded.js");
const DEAD_END = /^“Ready” on Jobs waits until the linked Loaders is Available, but the linked step of “Hand back” on Jobs is what lets the Loaders go from In repair\. Neither could ever be done\./u;
(0, node_test_1.default)('a recorded dead end that was put right later stops nothing either, and cannot be brought back', { timeout: 1_200_000 }, (0, booking_edges_recorded_js_1.company)('putRight', DEAD_END, (service) => {
    const [shop] = booking_edges_recorded_js_1.designs.putRight.changes;
    strict_1.default.ok(shop?.change.kind === 'changeSet');
    const handBack = shop.change.patches.find((one) => one.kind === 'addLinkedStep' && one.action === 'Hand back');
    return (0, booking_edges_recorded_js_1.refused)(service, handBack, DEAD_END);
}));
