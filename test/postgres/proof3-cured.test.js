"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-594 (estimate 330 s)
/**
 * PROOF-3: the rows of `PROOF-2-list.md` that batch 274 cures, on PostgreSQL
 * with the scenarios' own figures: two pumps on one order (HIRE S40), the days
 * to pay of each customer (S5), and the job that follows its order (S19, S25).
 * The fixed day in the plan (MAKE 21) is in `proof2-make-plan`.
 */
const node_test_1 = __importDefault(require("node:test"));
const proof3_cured_js_1 = require("../helpers/proof3-cured.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('what batch 274 cures', { timeout: 1_200_000 }, (t) => (0, proof_world_js_1.withProofWorld)('proof3-cured', proof3_cured_js_1.CURED_STEPS, (w) => (0, proof3_cured_js_1.cured)(t, w)));
