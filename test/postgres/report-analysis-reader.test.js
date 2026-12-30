"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-382 (estimate 316 s)
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const report_analysis_case_js_1 = require("../helpers/report-analysis-case.js");
(0, node_test_1.default)('REPORTS-1 s2: the archived 50 reader answers a query, then refuses the recorded v2 report and named measure by name', { timeout: 1_800_000 }, (0, report_analysis_case_js_1.reportAnalysisCase)(true));
