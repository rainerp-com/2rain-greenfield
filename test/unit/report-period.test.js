"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const report_period_js_1 = require("../../packages/runtime/src/report-period.js");
void (0, node_test_1.default)('a book year begins in the company’s own month', () => {
    for (const [day, month, from] of [
        ['2026-12-31', 1, '2026-01-01'],
        ['2027-01-01', 1, '2027-01-01'],
        ['2026-12-31', 7, '2026-07-01'],
        ['2026-06-30', 7, '2025-07-01'],
        ['2026-07-01', 7, '2026-07-01'],
        ['2028-02-29', 12, '2027-12-01'],
        ['0001-02-01', 7, '0001-01-01'],
    ])
        strict_1.default.equal((0, report_period_js_1.bookYearStart)(day, month), from, `${day} ${String(month)}`);
});
void (0, node_test_1.default)('only a day of the calendar is one', () => {
    strict_1.default.ok((0, report_period_js_1.isReportDay)('2028-02-29'));
    for (const no of ['2026-02-29', '2026-13-01', '31-12-2026', '', '2026-1-1'])
        strict_1.default.ok(!(0, report_period_js_1.isReportDay)(no), no);
    strict_1.default.equal((0, report_period_js_1.dayRefusal)(''), null);
    strict_1.default.equal((0, report_period_js_1.dayRefusal)('2026-12-31'), null);
    strict_1.default.match((0, report_period_js_1.dayRefusal)('2026-02-30'), /Give a day that exists/u);
});
