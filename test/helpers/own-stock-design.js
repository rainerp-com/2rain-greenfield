"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ownStockDesign = ownStockDesign;
/**
 * BUILT-IN-OUT-1: the design of `own-stock-world`, for tests without a database:
 * a company's own orders, arrivals (goods come in at a cost) and jobs.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/** That company's design with `more` of its own changes. */
function ownStockDesign(more = []) {
    const applied = (0, monthly_books_designs_js_1.booksChain)(more, (0, part_for_record_designs_js_1.withoutOrderingFor)());
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    return applied.authored;
}
