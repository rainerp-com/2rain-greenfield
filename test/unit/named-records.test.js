"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SCAN-1: which records a text names, where a read fails: that is no "nobody
 * has it".
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const named_records_js_1 = require("../../packages/runtime/src/named-records.js");
const view = {
    release: { releaseId: 'r', contentHash: 'h' },
    projections: {
        operation: { payload: { operations: [] } },
        query: { payload: { queries: [] } },
        surface: { payload: { surfaces: [] } },
    },
};
const ask = (find) => (0, named_records_js_1.recordsNamed)({
    view,
    company: null,
    queries: {
        invoke: () => Promise.reject(new Error('not asked')),
        previewEligibility: () => Promise.resolve('eligible'),
    },
    codes: { find },
}, 'KT-1');
(0, node_test_1.default)('a lost connection while codes are looked up is thrown on, never "no match"', async () => {
    const lost = Object.assign(new Error('Connection terminated'), {
        code: '08006',
    });
    await strict_1.default.rejects(ask(() => Promise.reject(lost)), (error) => error === lost);
    // Nobody has it, where the read did answer.
    strict_1.default.deepEqual(await ask(() => Promise.resolve([])), {
        records: [],
        nameOnly: false,
    });
});
