"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-606 (estimate 260 s)
/**
 * STOCK-SPEED-1: the repaired stock functions answer as the old ones did, over
 * the documents of a company that keeps no stock in its books
 * (test/helpers/stock-speed-documents.ts).
 */
const node_test_1 = __importDefault(require("node:test"));
const stock_speed_documents_js_1 = require("../helpers/stock-speed-documents.js");
(0, node_test_1.default)('stock documents answer as before the repair, without stock books', { timeout: 900_000 }, () => (0, stock_speed_documents_js_1.pairedDocuments)('stock-speed-plain', false));
