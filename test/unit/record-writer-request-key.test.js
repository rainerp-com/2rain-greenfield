"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const record_writer_transaction_js_1 = require("../../packages/postgres-provider/src/record-writer-transaction.js");
(0, node_test_1.default)('a row request key is stable in its revision, mode and step', () => {
    const job = 'abcdef00-0000-4000-8000-000000000001';
    const key = (0, record_writer_transaction_js_1.recordWriterRequestKey)('commit', job, 1, 2, 3);
    strict_1.default.match(key, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    strict_1.default.equal((0, record_writer_transaction_js_1.recordWriterRequestKey)('commit', job.toUpperCase(), 1, 2, 3), key);
    const alternatives = [
        (0, record_writer_transaction_js_1.recordWriterRequestKey)('rehearsal', job, 1, 2, 3),
        (0, record_writer_transaction_js_1.recordWriterRequestKey)('commit', job.replace(/1$/, '2'), 1, 2, 3),
        (0, record_writer_transaction_js_1.recordWriterRequestKey)('commit', job, 2, 2, 3),
        (0, record_writer_transaction_js_1.recordWriterRequestKey)('commit', job, 1, 3, 3),
        (0, record_writer_transaction_js_1.recordWriterRequestKey)('commit', job, 1, 2, 4),
    ];
    strict_1.default.equal(new Set([key, ...alternatives]).size, 6);
    for (const invalid of [NaN, Infinity, 0, -1, 0.5]) {
        strict_1.default.throws(() => (0, record_writer_transaction_js_1.recordWriterRequestKey)('commit', job, 1, invalid, 3), RangeError);
    }
});
