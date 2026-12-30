"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** PAIRS-1: every pair of parts that worked still works, share 10 of 10. */
const node_test_1 = __importDefault(require("node:test"));
const part_pairs_suite_js_1 = require("../helpers/part-pairs-suite.js");
for (const [name, check] of (0, part_pairs_suite_js_1.pairsOfShare)(10))
    (0, node_test_1.default)(name, check);
