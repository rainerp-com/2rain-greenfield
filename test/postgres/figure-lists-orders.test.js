"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-856 (estimate 120 s)
/**
 * LIST-SPEED-1 on the frozen design: the figures of the items beside the lines
 * of the retired orders, and those orders' own list. Only that design has these
 * tables and that list. What is claimed of them is claimed of a company's own
 * types, and of the stock itself, in `figure-lists.test.ts`.
 */
require("../helpers/use-orders-design.js");
const node_test_1 = __importDefault(require("node:test"));
const figure_lists_cases_js_1 = require("../helpers/figure-lists-cases.js");
(0, node_test_1.default)('LIST-SPEED-1: the items beside the retired orders, and the list of those orders', { timeout: 900_000 }, (t) => (0, figure_lists_cases_js_1.figureLists)(t, 'figure-lists-orders', true));
