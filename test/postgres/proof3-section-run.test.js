"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-868 (estimate 700 s)
/**
 * PROOF-3: the same shop builds: sections from ready-made ones with their kit
 * and their job, the plan of the shop, and a section billed to its own income
 * account. Set up from blank as `proof3-long-run` is, on a database of its own.
 */
const node_test_1 = __importDefault(require("node:test"));
const proof3_company_js_1 = require("../helpers/proof3-company.js");
const proof3_days_js_1 = require("../helpers/proof3-days.js");
const proof3_world_js_1 = require("../helpers/proof3-world.js");
(0, node_test_1.default)('one company that builds, one run', { timeout: 1_200_000 }, (t) => (0, proof3_world_js_1.withCompany)('proof3-section-run', proof3_company_js_1.BUILDING_STEPS, (company) => (0, proof3_days_js_1.buildingDays)(t, company)));
