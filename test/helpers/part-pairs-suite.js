"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pairsOfShare = pairsOfShare;
/** PAIRS-1: one share of the ratchet, as a test file runs it. */
const strict_1 = __importDefault(require("node:assert/strict"));
const part_pairs_sets_js_1 = require("./part-pairs-sets.js");
/**
 * The names and the checks of one share. The test file declares them itself:
 * the record of what ran goes by the file that declares a test, and ten files
 * that share a helper could not be told apart.
 */
function pairsOfShare(file) {
    return [
        ...[...(0, part_pairs_sets_js_1.share)(part_pairs_sets_js_1.RATCHET.sets, file).entries()].map(([index, ids]) => [
            `share ${String(file)}, design ${String(index + 1)}: ${String(ids.length)} parts work together`,
            () => {
                strict_1.default.equal((0, part_pairs_sets_js_1.setSays)(ids), null);
            },
        ]),
        ...(0, part_pairs_sets_js_1.share)(part_pairs_sets_js_1.RATCHET.alone, file).map(([first, second]) => [
            `${first}, then ${second}: they work`,
            () => {
                strict_1.default.equal((0, part_pairs_sets_js_1.pairSays)(first, second), null);
            },
        ]),
    ];
}
