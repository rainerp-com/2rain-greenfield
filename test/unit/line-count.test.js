"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** SCAN-1: which box of a line says how many, and one more of it. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const line_count_js_1 = require("../../packages/canonical-model/src/line-count.js");
const box = (fieldId, number = true, priced = false) => ({
    fieldId,
    number,
    priced,
});
(0, node_test_1.default)('the box is what an act of the design says, else the only number, else nobody knows', () => {
    strict_1.default.equal((0, line_count_js_1.lineCountField)([], [box('note', false), box('many')]), 'many');
    strict_1.default.equal((0, line_count_js_1.lineCountField)([], [box('note', false)]), null);
    // Two numbers and nothing that tells them apart: no guess, never a price.
    strict_1.default.equal((0, line_count_js_1.lineCountField)([], [box('many'), box('price')]), null);
    const posts = (quantity, lifecycle = 'active') => ({
        lifecycle,
        documentPosting: { roles: { quantity, item: 'item' } },
    });
    const holds = { lineStock: { host: { quantity: 'many' } } };
    const two = [box('price'), box('many')];
    strict_1.default.equal((0, line_count_js_1.lineCountField)([posts('many')], two), 'many');
    strict_1.default.equal((0, line_count_js_1.lineCountField)([holds], two), 'many');
    strict_1.default.equal((0, line_count_js_1.lineCountField)([posts('many', 'retired')], two), null);
    strict_1.default.equal((0, line_count_js_1.lineCountField)([posts('elsewhere')], two), null);
    strict_1.default.equal((0, line_count_js_1.lineCountField)([], [box('many', true, true), box('price')]), 'many');
    // Two acts that count another box each.
    strict_1.default.equal((0, line_count_js_1.lineCountField)([posts('price'), holds], two), null);
});
(0, node_test_1.default)('one more keeps the number exact, and counts on nothing that is none', () => {
    for (const [was, is] of [
        ['', '1'],
        [null, '1'],
        [undefined, '1'],
        ['1', '2'],
        [9, '10'],
        ['2.50', '3.50'],
        ['99999999999999999999', '100000000000000000000'],
        ['-1', null],
        ['1e3', null],
        ['many', null],
        [{ value: 3 }, null],
    ])
        strict_1.default.equal((0, line_count_js_1.oneMore)(was), is, String(was));
});
