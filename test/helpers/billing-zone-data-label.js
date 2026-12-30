"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.quoteUnder2025c = quoteUnder2025c;
exports.reviewUnder2025c = reviewUnder2025c;
/**
 * TIME-ZONE-DATA-1. A billing quote records the zone data it was computed
 * under (`calendar.zoneData`, from `process.versions.tz`), now 2026f. Goldens
 * measured under Node 22.22.2's built-in 2025c fall on dates where 2025c and
 * 2026f give the same offsets, so every other byte is unchanged. These helpers
 * put back only that label (and the digests over it) so a golden keeps
 * proving the same bytes; they first check the digests they replace.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
/** The quote as computed under zone data 2025c, every other byte unchanged. */
function quoteUnder2025c(quote) {
    const { inputs, inputDigest, resultDigest, ...result } = quote;
    strict_1.default.equal(result.calendar.zoneData, process.versions.tz);
    strict_1.default.equal((0, terms_js_1.digest)(result), resultDigest);
    const relabelled = {
        ...result,
        calendar: { ...result.calendar, zoneData: '2025c' },
    };
    return {
        ...relabelled,
        inputs,
        inputDigest,
        resultDigest: (0, terms_js_1.digest)(relabelled),
    };
}
/** An arrears review as computed under zone data 2025c. */
function reviewUnder2025c(review) {
    const reviewDigest = (quote) => (0, terms_js_1.digest)({
        cycle: review.cycle,
        inputDigest: quote.inputDigest,
        resultDigest: quote.resultDigest,
    });
    strict_1.default.equal(reviewDigest(review.quote), review.quoteDigest);
    const quote = quoteUnder2025c(review.quote);
    return { ...review, quote, quoteDigest: reviewDigest(quote) };
}
