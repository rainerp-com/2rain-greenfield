"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-610 (estimate 880 s)
/**
 * PROOF-3: one company that repairs, sells and bills, on one database, in one
 * long run: what several scenarios of PROOF-2 left untried. It is set up from
 * blank by the drafts of Customize's own forms, saved, approved and made live.
 * “TODAY WRONG” and “A GAP” assert what the program does today; the cure turns
 * such a test over. The days that build are in `proof3-section-run`,
 * those that hire out in `proof3-hire-run`. The record is
 * `docs/execution/packets/PROOF-3.md`.
 */
const node_test_1 = __importDefault(require("node:test"));
const proof3_company_js_1 = require("../helpers/proof3-company.js");
const proof3_days_js_1 = require("../helpers/proof3-days.js");
const proof3_world_js_1 = require("../helpers/proof3-world.js");
(0, node_test_1.default)('one company, one long run', { timeout: 1_700_000 }, (t) => (0, proof3_world_js_1.withCompany)('proof3-long-run', proof3_company_js_1.REPAIR_STEPS, (company) => (0, proof3_days_js_1.repairDays)(t, company)));
