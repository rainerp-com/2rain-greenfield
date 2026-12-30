"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// unit-suite: unit
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const control_semantics_js_1 = require("../../apps/web/src/control-semantics.js");
const stock_numbers_js_1 = require("../../apps/web/src/stock-numbers.js");
const series = (first, count) => {
    const read = (0, stock_numbers_js_1.numberSeries)(first, count);
    return 'numbers' in read ? read.numbers : read.problem;
};
(0, node_test_1.default)('NUMBERS-MANY-1: a first number and how many are counted on, never guessed', () => {
    strict_1.default.deepEqual(series('F-001', '5'), [
        'F-001',
        'F-002',
        'F-003',
        'F-004',
        'F-005',
    ]);
    strict_1.default.deepEqual(series('F-98', '4'), ['F-98', 'F-99', 'F-100', 'F-101']);
    strict_1.default.deepEqual(series('2026/0099', '2'), ['2026/0099', '2026/0100']);
    // Longer than a number JavaScript counts exactly.
    strict_1.default.deepEqual(series('99999999999999999998', '3'), [
        '99999999999999999998',
        '99999999999999999999',
        '100000000000000000000',
    ]);
    strict_1.default.deepEqual(series('A-7B', '1'), ['A-7B']);
    strict_1.default.match(series('A-7B', '2'), /does not end in a digit/u);
    strict_1.default.match(series('F-1', '0'), /how many/u);
    strict_1.default.match(series('F-1', '2.5'), /how many/u);
    strict_1.default.match(series('F-1', ''), /how many/u);
    strict_1.default.match(series('', '5'), /first number/u);
    strict_1.default.match(series('F-1', '201'), /at most 200 numbers/u);
    strict_1.default.equal(series('F-1', '200').length, 200);
    strict_1.default.deepEqual(series('', ''), []);
});
(0, node_test_1.default)('NUMBERS-MANY-1: pasted and counted numbers are one list against the quantity', () => {
    const sent = { k: 'F-009\r\nF-010', 'k+first': 'F-001', 'k+count': '3' };
    const read = (0, stock_numbers_js_1.typedNumbers)('k', sent);
    strict_1.default.ok('text' in read);
    strict_1.default.equal((0, stock_numbers_js_1.submittedNumbers)('k', sent), read.text);
    const against = (text, quantity) => {
        const said = (0, stock_numbers_js_1.readNumbers)(text, 'unit', quantity);
        return 'entries' in said
            ? said.entries.map(({ number }) => number).join(' ')
            : said.problem;
    };
    strict_1.default.equal(against(read.text, '5'), 'F-009 F-010 F-001 F-002 F-003');
    strict_1.default.match(against(read.text, '6'), /add up to 5, and the quantity is 6/u);
    strict_1.default.match(against(read.text, '4'), /add up to 5, and the quantity is 4/u);
    strict_1.default.equal(against('F-001\nf-001', '2'), 'Number f-001 is here twice.');
    // A series that cannot be counted leaves what was typed as it was.
    strict_1.default.ok('problem' in (0, stock_numbers_js_1.typedNumbers)('k', { k: 'X', 'k+first': 'Y' }));
    strict_1.default.equal((0, stock_numbers_js_1.submittedNumbers)('k', { k: 'X', 'k+first': 'Y' }), 'X');
});
(0, node_test_1.default)('NUMBERS-MANY-1: the two boxes are named after their line and escaped', () => {
    const html = (0, control_semantics_js_1.renderSeries)('a"b', 'Line 1');
    strict_1.default.match(html, /name="a&quot;b\+first"/u);
    strict_1.default.match(html, /aria-label="Line 1, how many"/u);
});
(0, node_test_1.default)('NUMBERS-MANY-1: what stays behind is said, and an amount is never multiplied', () => {
    const five = (0, stock_numbers_js_1.numberSeries)('F-1', '2');
    strict_1.default.ok('numbers' in five);
    const entries = five.numbers.map((number) => ({ number, quantity: '1' }));
    strict_1.default.match((0, stock_numbers_js_1.listedNumbersWords)(entries, false), /^2 numbers: F-1, F-2\. .*with what else this line says\.$/u);
    strict_1.default.match((0, stock_numbers_js_1.listedNumbersWords)(entries, true), /A value of this line that you may not see stays on the first of them only\.$/u);
    // One number is one line: nothing stays behind.
    strict_1.default.doesNotMatch((0, stock_numbers_js_1.listedNumbersWords)(entries.slice(0, 1), true), /see/u);
    strict_1.default.match((0, stock_numbers_js_1.amountBesideNumbers)('Freight', '100', 5), /also says Freight 100, and it would stand on each of the 5 lines/u);
});
