"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-629 (estimate 400 s)
/**
 * OPENED-FILLS-1 on PostgreSQL, PROOF-3 row (5) turned round: a check that
 * Confirm opens names the hire and the pump that is booked from its first
 * moment. And a hire that starts with a yes/no of its customer. Set up by the
 * drafts of Customize only. Hires, pumps and checks are a test case (rule 17).
 */
const node_test_1 = __importDefault(require("node:test"));
const opened_fills_days_js_1 = require("../helpers/opened-fills-days.js");
const opened_fills_steps_js_1 = require("../helpers/opened-fills-steps.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('what Confirm opens names what is booked', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('opened-fills', opened_fills_steps_js_1.OPENED_FILLS_STEPS, (w) => (0, opened_fills_days_js_1.openedFillsDays)(t, w)));
