"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-251 (estimate 396 s)
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const report_analysis_case_js_1 = require("../helpers/report-analysis-case.js");
(0, node_test_1.default)('REPORTS-1 s2: North ages invoices, groups by a linked Site, counts lines and distinct parents, trials a measure, and never sees South', { timeout: 1_800_000 }, (0, report_analysis_case_js_1.reportAnalysisCase)(false));
