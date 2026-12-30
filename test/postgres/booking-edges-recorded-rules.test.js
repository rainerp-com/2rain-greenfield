"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-109 (estimate 532 s)
/** BOOKING-EDGES-1, review round 9: two recorded rules that wait for each other
 * (`test/helpers/booking-edges-recorded.ts`). */
const node_test_1 = __importDefault(require("node:test"));
const booking_edges_recorded_js_1 = require("../helpers/booking-edges-recorded.js");
(0, node_test_1.default)('two recorded rules that wait for each other stop no later change, review or upgrade; a new second one is refused', { timeout: 1_200_000 }, (0, booking_edges_recorded_js_1.company)('waiting', /^“Close” on Jobs waits until the linked Visits is Finished, and “Finish” on Visits waits until the linked Jobs is Closed\. Neither could ever be done\./u));
