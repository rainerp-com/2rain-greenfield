"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-222 (estimate 413 s)
/** BOOKING-EDGES-1, review round 9: a recorded list that nobody was asked about
 * (`test/helpers/booking-edges-recorded.ts`). */
const node_test_1 = __importDefault(require("node:test"));
const booking_edges_recorded_js_1 = require("../helpers/booking-edges-recorded.js");
(0, node_test_1.default)('a list recorded before it asked who has the loader stops no later change, review or upgrade; a new one still asks', { timeout: 1_200_000 }, (0, booking_edges_recorded_js_1.company)('paint', /“To paint” on Jobs \(it also does “Paint” on the Loaders\)\. It goes between two stages in which Loaders cannot be booked\. Say yes or no for it\./u));
