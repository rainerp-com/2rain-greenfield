"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-AT-CAP-1, review round 2, pure: random hires billed draft by draft,
 * corrected while the first bill is a draft, charged until their agreed end or
 * not, and standing still for months. A file of its own: it takes most of a
 * minute.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_at_cap_coverage_js_1 = require("../helpers/bill-at-cap-coverage.js");
(0, node_test_1.default)('every press of a random hire: no error, nothing above what is owed, nothing ended left waiting, too much always said', (t) => {
    const result = (0, bill_at_cap_coverage_js_1.randomDrafts)(2026, 1000, 45_000);
    t.diagnostic(JSON.stringify(result));
    strict_1.default.ok(result.hires >= 150, 'too few hires to say anything');
    for (const many of [
        result.draftsCorrected,
        result.untilAgreedEnd,
        result.over,
    ])
        strict_1.default.ok(many > 40, JSON.stringify(result));
    strict_1.default.ok(result.longStill > 5, JSON.stringify(result));
});
