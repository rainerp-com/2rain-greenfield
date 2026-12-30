"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * Live releases keep opening, on the FROZEN design of before the built-in
 * orders went, whose records the posting code still recognises. The same tests
 * on the application as it ships: `stored-release-reads-shipped.test.ts`.
 */
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const stored_release_cases_js_1 = require("../helpers/stored-release-cases.js");
for (const [name, run] of stored_release_cases_js_1.STORED_RELEASE_CASES)
    (0, node_test_1.default)(name, run);
