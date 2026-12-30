"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
// ASSET-LINES-1: the review of a bill says which of its lines a machine is.
(0, node_test_1.default)('a journal line is named by the bill line it stands for', () => {
    const lines = [
        { record_id: 'b', number: '1', name: 'Loader, yellow' },
        { record_id: 'a', number: '2', name: null },
    ];
    strict_1.default.equal((0, open_item_capability_executor_js_1.billLineWords)(lines, 'b'), 'Line 1: Loader, yellow');
    strict_1.default.equal((0, open_item_capability_executor_js_1.billLineWords)(lines, 'a'), 'Line 2');
    // Without a number of its own: the place it stands in.
    strict_1.default.equal((0, open_item_capability_executor_js_1.billLineWords)([{ record_id: 'c', number: null, name: null }], 'c'), 'Line 1');
    for (const other of [null, 'tax-a'])
        strict_1.default.equal((0, open_item_capability_executor_js_1.billLineWords)(lines, other), null);
});
