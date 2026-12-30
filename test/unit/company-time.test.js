"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** LOST-SAYS-1: a stored instant in the words of the company's own calendar. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const company_time_js_1 = require("../../packages/runtime/src/company-time.js");
const ZONE = 'America/Edmonton';
(0, node_test_1.default)('a closed time that ends with a day of the company is that day, never a UTC time', () => {
    for (const end of ['2026-12-04T05:59:00.000Z', '2026-12-04T05:59:59.999Z'])
        strict_1.default.equal((0, company_time_js_1.closedThroughWords)(end, ZONE), '3 December 2026');
    // The two days on which the clock changes have ends of their own.
    strict_1.default.equal((0, company_time_js_1.closedThroughWords)('2026-03-09T03:59:59.999Z', 'America/Toronto'), '8 March 2026');
    strict_1.default.equal((0, company_time_js_1.closedThroughWords)('2026-11-02T04:59:59.999Z', 'America/Toronto'), '1 November 2026');
});
(0, node_test_1.default)('a day that begins at four in the morning ends then', () => {
    const end = '2026-12-04T09:59:59.999Z';
    strict_1.default.equal((0, company_time_js_1.closedThroughWords)(end, ZONE, '04:00:00'), '3 December 2026');
    strict_1.default.equal((0, company_time_js_1.closedThroughWords)(end, ZONE), '4 December 2026, 03:59');
    // Both nights the clock changes, and the days beside them.
    for (const [at, day] of [
        ['2026-03-08T07:59:59.999Z', '7 March 2026'],
        ['2026-03-09T07:59:59.999Z', '8 March 2026'],
        ['2026-11-01T08:59:59.999Z', '31 October 2026'],
        ['2026-11-02T08:59:59.999Z', '1 November 2026'],
    ])
        strict_1.default.equal((0, company_time_js_1.closedThroughWords)(at, 'America/Toronto', '04:00:00'), day);
});
(0, node_test_1.default)('a closed time that ends within a day says the minute, so the rest of that day is not called closed', () => {
    strict_1.default.equal((0, company_time_js_1.closedThroughWords)('2026-12-03T18:30:00.000Z', ZONE), '3 December 2026, 12:30');
});
(0, node_test_1.default)('a moment is told in the company’s day, and without a calendar it says UTC', () => {
    const at = '2026-12-04T05:59:00.000Z';
    strict_1.default.equal((0, company_time_js_1.companyMomentWords)(at, ZONE), '3 December 2026, 23:59');
    strict_1.default.equal((0, company_time_js_1.companyDayWords)(at, ZONE), '3 December 2026');
    strict_1.default.equal((0, company_time_js_1.companyMomentWords)(at, null), '4 December 2026, 05:59 UTC');
    strict_1.default.equal((0, company_time_js_1.companyDayWords)(at, null), '4 December 2026 (UTC)');
    strict_1.default.equal((0, company_time_js_1.closedThroughWords)(at, null), '4 December 2026, 05:59 UTC');
});
